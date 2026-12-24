# Settings persistence

`SettingsService` stores one JSON document in
`os.UserConfigDir()/seedown/settings.json`; the first load writes the
defaults. Values carried: the color theme (`system`, `light` or `dark`),
editor and preview font families, editor font size (clamped in both the
dialog and the loader), the UI font size, the image width, the default
open mode for new tabs and the
default newline for new files. Unknown or
missing values fall back to the defaults, so older settings files gain
the system theme. A file that does not parse is kept as
`settings.json.bak` and the defaults replace it, so the app keeps
working and the user's data survives under the backup.
The settings dialog fills the editor and preview fields' shared datalist
from `FontService.List` while keeping both fields freely editable, so
any family the system resolves can be entered even if it is missing from
the list. The frontend applies font settings as CSS variables on the
document root, so the editor and preview pick them up without
rerenders. The preview font changes the prose in `.markdown-body`; code
keeps `--editor-font` and KaTeX rules keep the formula fonts.

The frontend resolves the theme to `data-theme="light"` or
`data-theme="dark"` on the root, so explicit choices override the system
scheme and the system choice follows it live. Both `style.css` and
`chroma.css` key their dark colors off that attribute, and `color-scheme`
follows the same attribute so scrollbars and native controls match.
`index.html` resolves the system scheme in its head before the stylesheet
loads to avoid a first-paint flash.
