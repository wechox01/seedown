package fileio

import (
	"bytes"
	"errors"
	"testing"
)

func TestDetect(t *testing.T) {
	tests := []struct {
		name string
		data []byte
		want Encoding
	}{
		{"empty", nil, EncodingUTF8},
		{"ascii", []byte("hello"), EncodingUTF8},
		{"utf-8 bom", append(append([]byte{}, BOM...), "你好"...), EncodingUTF8BOM},
		{"utf-8 chinese", []byte("你好,世界"), EncodingUTF8},
		{"gbk chinese", []byte{0xC4, 0xE3, 0xBA, 0xC3}, EncodingGB18030}, // "你好" in GBK
		{"gb18030 four byte", []byte{0x81, 0x30, 0x81, 0x30}, EncodingGB18030},
		{"invalid bytes", []byte{0xFF, 0xFB, 0x00}, EncodingUTF8},
		{"utf-16le bom", append([]byte{0xFF, 0xFE}, "你好"...), EncodingUTF16LE},
		{"utf-16be bom", append([]byte{0xFE, 0xFF}, "你好"...), EncodingUTF16BE},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := Detect(tt.data); got != tt.want {
				t.Errorf("Detect(% x) = %q, want %q", tt.data, got, tt.want)
			}
		})
	}
}

func TestDecode(t *testing.T) {
	tests := []struct {
		name    string
		data    []byte
		enc     Encoding
		want    string
		wantErr error
	}{
		{"utf-8", []byte("hello\n"), EncodingUTF8, "hello\n", nil},
		{"utf-8 strips bom", append(append([]byte{}, BOM...), "hi"...), EncodingUTF8BOM, "hi", nil},
		{"utf-8 bom encoding without bom", []byte("hi"), EncodingUTF8BOM, "hi", nil},
		{"invalid utf-8 replaced", []byte{0xFF, 'a'}, EncodingUTF8, "\uFFFDa", nil},
		{"gbk", []byte{0xC4, 0xE3, 0xBA, 0xC3}, EncodingGBK, "你好", nil},
		{"gb18030", []byte{0xC4, 0xE3, 0xBA, 0xC3}, EncodingGB18030, "你好", nil},
		{"utf-16le strips bom", []byte{0xFF, 0xFE, 0x60, 0x4F, 0x7D, 0x59}, EncodingUTF16LE, "你好", nil},
		{"utf-16be strips bom", []byte{0xFE, 0xFF, 0x4F, 0x60, 0x59, 0x7D}, EncodingUTF16BE, "你好", nil},
		{"utf-16le without bom", []byte{0x60, 0x4F}, EncodingUTF16LE, "你", nil},
		{"utf-16be without bom", []byte{0x4F, 0x60}, EncodingUTF16BE, "你", nil},
		{"empty encoding is utf-8", []byte("hi"), "", "hi", nil},
		{"unknown encoding", []byte("hi"), Encoding("koi8-r"), "", ErrUnknownEncoding},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Decode(tt.data, tt.enc)
			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Decode(% x, %q) error = %v, want %v", tt.data, tt.enc, err, tt.wantErr)
			}
			if got != tt.want {
				t.Errorf("Decode(% x, %q) = %q, want %q", tt.data, tt.enc, got, tt.want)
			}
		})
	}
}

func TestEncode(t *testing.T) {
	tests := []struct {
		name    string
		text    string
		enc     Encoding
		want    []byte
		wantErr error
	}{
		{"utf-8", "hello\n", EncodingUTF8, []byte("hello\n"), nil},
		{"empty encoding is utf-8", "hi", "", []byte("hi"), nil},
		{"utf-8 bom prepends mark", "hi", EncodingUTF8BOM, append(append([]byte{}, BOM...), 'h', 'i'), nil},
		{"gbk", "你好", EncodingGBK, []byte{0xC4, 0xE3, 0xBA, 0xC3}, nil},
		{"gb18030", "你好", EncodingGB18030, []byte{0xC4, 0xE3, 0xBA, 0xC3}, nil},
		{"utf-16le prepends bom", "你", EncodingUTF16LE, []byte{0xFF, 0xFE, 0x60, 0x4F}, nil},
		{"utf-16be prepends bom", "你", EncodingUTF16BE, []byte{0xFE, 0xFF, 0x4F, 0x60}, nil},
		{"gbk euro sign", "€", EncodingGBK, []byte{0x80}, nil},
		{"unknown encoding", "hi", Encoding("koi8-r"), nil, ErrUnknownEncoding},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Encode(tt.text, tt.enc)
			if tt.wantErr != nil {
				if !errors.Is(err, tt.wantErr) {
					t.Fatalf("Encode(%q, %q) error = %v, want %v", tt.text, tt.enc, err, tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("Encode(%q, %q) error = %v, want nil", tt.text, tt.enc, err)
			}
			if !bytes.Equal(got, tt.want) {
				t.Errorf("Encode(%q, %q) = % x, want % x", tt.text, tt.enc, got, tt.want)
			}
		})
	}
}

func TestEncodeRejectsUnrepresentable(t *testing.T) {
	if _, err := Encode("𠀀", EncodingGBK); err == nil {
		t.Error("Encode of a rune GBK cannot represent, error = nil, want an error")
	}
}

func TestEncodeDecodeRoundTrip(t *testing.T) {
	tests := []struct {
		name string
		enc  Encoding
		text string
	}{
		{"utf-8", EncodingUTF8, "Hello, 世界!\nline 2\r\nline 3"},
		{"utf-8 bom", EncodingUTF8BOM, "Hello, 世界!"},
		{"gb18030", EncodingGB18030, "Hello, 世界! 𠀀 €\n"},
		{"gbk", EncodingGBK, "Hello, 世界,€"},
		{"utf-16le", EncodingUTF16LE, "Hello, 世界!\nline 2\r\nline 3"},
		{"utf-16be", EncodingUTF16BE, "Hello, 世界! 𠀀"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			data, err := Encode(tt.text, tt.enc)
			if err != nil {
				t.Fatalf("Encode error = %v", err)
			}
			got, err := Decode(data, tt.enc)
			if err != nil {
				t.Fatalf("Decode error = %v", err)
			}
			if got != tt.text {
				t.Errorf("round trip = %q, want %q", got, tt.text)
			}
		})
	}
}
