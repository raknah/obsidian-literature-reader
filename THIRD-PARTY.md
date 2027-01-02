# Third-party software

No third-party library is bundled in `main.js`. It is built from this repository's own source.

## Used, not included

- **PDF.js**: the copy that comes with Obsidian, with its character maps, fonts and decoders. It is loaded when a PDF opens.
- **Obsidian API** and **CodeMirror**: provided by Obsidian while the plugin runs.
- **Lucide icons**: drawn by Obsidian from its own copy. The plugin only names them.
- **Tesseract** (Apache License 2.0): a separate program that you install yourself, only if you want text read from scans. The plugin runs it on your computer.
- **Pandoc** (GPL), **ffmpeg** (LGPL or GPL, depending on the build) and **whisper.cpp** with its models (MIT): separate programs that you install yourself, for exporting articles and for writing down recordings. The plugin runs them on your computer.

## Online services

The services the plugin asks for references are listed in the [README](README.md#what-goes-online). None of their code or data ships with the plugin.
