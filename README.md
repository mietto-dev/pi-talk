# pi-talk

Speech-to-text extension package for Pi.

## Included

- inline `MIC / REC / ...` editor button
- mouse click start/stop
- ffmpeg-based recording
- OpenAI transcription
- auto-stop on silence

## Package layout

- `extensions/pi-talk/` — extension source
- `.env.example` — required env vars
- `demo.png` — screenshot

## Local development

Create an `.env` file from `.env.example` and set:

- `OPENAI_API_KEY`
- optional: `OPENAI_TRANSCRIPTION_MODEL`

## Testing

Opening Pi in this repo directory alone will **not** auto-load the package yet, because this repo is a package source, not a project-local `.pi/extensions` folder.

Use one of these:

```bash
pi -e /home/gotardo/Development/pi-talk
```

or install it into a project:

```bash
pi install /home/gotardo/Development/pi-talk -l
```

Then open Pi in that target project and test there.
