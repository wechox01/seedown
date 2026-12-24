/** unescapeExtended interprets the escapes extended mode supports: \t,
 * \n, \r, \f, \v, \0, \\, \xHH, \uHHHH and \u{...}. Unknown escapes stay
 * as typed so a misspelled escape cannot silently change the query. */
export function unescapeExtended(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (ch !== "\\" || i + 1 >= input.length) {
      out += ch;
      continue;
    }
    const next = input[++i]!;
    switch (next) {
      case "n":
        out += "\n";
        break;
      case "r":
        out += "\r";
        break;
      case "t":
        out += "\t";
        break;
      case "f":
        out += "\f";
        break;
      case "v":
        out += "\v";
        break;
      case "0":
        out += "\0";
        break;
      case "\\":
        out += "\\";
        break;
      case "x": {
        const hex = input.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 2;
        } else {
          out += "\\x";
        }
        break;
      }
      case "u": {
        if (input[i + 1] === "{") {
          const end = input.indexOf("}", i + 2);
          const hex = end > i + 2 ? input.slice(i + 2, end) : "";
          if (end > 0 && /^[0-9a-fA-F]{1,6}$/.test(hex)) {
            const code = Number.parseInt(hex, 16);
            if (code <= 0x10ffff) {
              out += String.fromCodePoint(code);
              i = end;
              break;
            }
          }
          out += "\\u";
          break;
        }
        const hex = input.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 4;
        } else {
          out += "\\u";
        }
        break;
      }
      default:
        out += `\\${next}`;
    }
  }
  return out;
}
