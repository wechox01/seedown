package fileio

import (
	"bytes"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/encoding/unicode"
)

// Encoding is a text encoding Seedown reads and writes.
type Encoding string

const (
	// EncodingUTF8 is UTF-8 without a byte order mark.
	EncodingUTF8 Encoding = "utf-8"
	// EncodingUTF8BOM is UTF-8 with a byte order mark.
	EncodingUTF8BOM Encoding = "utf-8-bom"
	// EncodingGB18030 is the Chinese national standard encoding, which
	// covers all of Unicode.
	EncodingGB18030 Encoding = "gb18030"
	// EncodingGBK is the GBK extension of GB2312, also known as Code
	// Page 936.
	EncodingGBK Encoding = "gbk"
	// EncodingUTF16LE is UTF-16 little endian with a byte order mark.
	EncodingUTF16LE Encoding = "utf-16le"
	// EncodingUTF16BE is UTF-16 big endian with a byte order mark.
	EncodingUTF16BE Encoding = "utf-16be"
)

// ErrUnknownEncoding reports an encoding Seedown does not handle.
var ErrUnknownEncoding = errors.New("unknown encoding")

// BOM is the UTF-8 byte order mark.
var BOM = []byte{0xEF, 0xBB, 0xBF}

// BOMUTF16LE and BOMUTF16BE are the UTF-16 byte order marks.
var (
	BOMUTF16LE = []byte{0xFF, 0xFE}
	BOMUTF16BE = []byte{0xFE, 0xFF}
)

// HasBOM reports whether data starts with the UTF-8 byte order mark.
func HasBOM(data []byte) bool {
	return bytes.HasPrefix(data, BOM)
}

// Detect returns the encoding data is most likely written in: UTF-8 when it
// starts with a byte order mark or is valid UTF-8, UTF-16 when it starts
// with a UTF-16 byte order mark, GB18030 when decoding and re-encoding with
// it restores the original bytes, and UTF-8 as the fallback.
func Detect(data []byte) Encoding {
	if HasBOM(data) {
		return EncodingUTF8BOM
	}
	if bytes.HasPrefix(data, BOMUTF16LE) {
		return EncodingUTF16LE
	}
	if bytes.HasPrefix(data, BOMUTF16BE) {
		return EncodingUTF16BE
	}
	if utf8.Valid(data) {
		return EncodingUTF8
	}
	if isGB18030(data) {
		return EncodingGB18030
	}
	return EncodingUTF8
}

// isGB18030 reports whether data survives a GB18030 decode and re-encode
// round trip, which tolerates its few unassigned sequences.
func isGB18030(data []byte) bool {
	text, err := simplifiedchinese.GB18030.NewDecoder().Bytes(data)
	if err != nil {
		return false
	}
	back, err := simplifiedchinese.GB18030.NewEncoder().Bytes(text)
	return err == nil && bytes.Equal(back, data)
}

// Decode turns data written in enc into text. Bytes the encoding cannot
// represent become U+FFFD, and a leading byte order mark is removed.
func Decode(data []byte, enc Encoding) (string, error) {
	data = bytes.TrimPrefix(data, BOM)
	switch enc {
	case "", EncodingUTF8, EncodingUTF8BOM:
		return strings.ToValidUTF8(string(data), "\uFFFD"), nil
	case EncodingGB18030:
		text, err := simplifiedchinese.GB18030.NewDecoder().Bytes(data)
		if err != nil {
			return "", fmt.Errorf("decode gb18030: %w", err)
		}
		return string(text), nil
	case EncodingGBK:
		text, err := simplifiedchinese.GBK.NewDecoder().Bytes(data)
		if err != nil {
			return "", fmt.Errorf("decode gbk: %w", err)
		}
		return string(text), nil
	case EncodingUTF16LE:
		text, err := unicode.UTF16(unicode.LittleEndian, unicode.UseBOM).NewDecoder().Bytes(data)
		if err != nil {
			return "", fmt.Errorf("decode utf-16le: %w", err)
		}
		return string(text), nil
	case EncodingUTF16BE:
		text, err := unicode.UTF16(unicode.BigEndian, unicode.UseBOM).NewDecoder().Bytes(data)
		if err != nil {
			return "", fmt.Errorf("decode utf-16be: %w", err)
		}
		return string(text), nil
	default:
		return "", fmt.Errorf("%w: %q", ErrUnknownEncoding, enc)
	}
}

// Encode turns text into bytes written in enc, prepending the byte order
// mark for EncodingUTF8BOM. It fails when text holds runes enc cannot
// represent, rather than replacing them silently.
func Encode(text string, enc Encoding) ([]byte, error) {
	switch enc {
	case "", EncodingUTF8:
		return []byte(text), nil
	case EncodingUTF8BOM:
		out := make([]byte, len(BOM)+len(text))
		copy(out, BOM)
		copy(out[len(BOM):], text)
		return out, nil
	case EncodingGB18030:
		encoded, err := simplifiedchinese.GB18030.NewEncoder().String(text)
		if err != nil {
			return nil, fmt.Errorf("encode gb18030: %w", err)
		}
		return []byte(encoded), nil
	case EncodingGBK:
		encoded, err := simplifiedchinese.GBK.NewEncoder().String(text)
		if err != nil {
			return nil, fmt.Errorf("encode gbk: %w", err)
		}
		return []byte(encoded), nil
	case EncodingUTF16LE:
		encoded, err := unicode.UTF16(unicode.LittleEndian, unicode.UseBOM).NewEncoder().String(text)
		if err != nil {
			return nil, fmt.Errorf("encode utf-16le: %w", err)
		}
		return []byte(encoded), nil
	case EncodingUTF16BE:
		encoded, err := unicode.UTF16(unicode.BigEndian, unicode.UseBOM).NewEncoder().String(text)
		if err != nil {
			return nil, fmt.Errorf("encode utf-16be: %w", err)
		}
		return []byte(encoded), nil
	default:
		return nil, fmt.Errorf("%w: %q", ErrUnknownEncoding, enc)
	}
}
