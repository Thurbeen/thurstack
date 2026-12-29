# The thurstack logo

thurstack's set from the Thurbeen logo family. The rules for drawing and using it are in the
[family's brand guide](https://github.com/Thurbeen/thurbeen.github.io/blob/main/brand/README.md);
the files here are copies, so change them there, not here.

| File | What |
| --- | --- |
| `mark-light.svg`, `mark-dark.svg` | The mark alone, still, for a light and a dark ground. |
| `mark-animated-light.svg`, `mark-animated-dark.svg` | The mark alone, moving. |
| `logo-light.svg`, `logo-dark.svg` | The mark with the name, still. |
| `logo-animated-light.svg`, `logo-animated-dark.svg` | The mark with the name, moving. |
| `mark-mono.svg` | One colour: it takes the colour of the text around it. |
| `icon.svg` | The mark on its ink plate, for a tab or an app window. |
| `icon.png` | The icon at 256 × 256, only where SVG cannot show. |

The moving files loop every 6 seconds from CSS inside the file and stand still under
`prefers-reduced-motion`. No file loads anything from outside itself. `pnpm static` checks both,
and that the [README](../README.md) opens with the logo for the reader's ground.
