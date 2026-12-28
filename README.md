# Partwright

Partwright turns local audio and video into editable sheet music, guitar or bass tabs, and three-voice slaptop cajon charts. The static site runs audio analysis in a browser worker. GitHub Pages serves the site files and the browser keeps the recordings on your device.

## Publish to GitHub Pages

1. Create a GitHub repository. A public repository works with GitHub Free.
2. Extract the release ZIP and commit its contents to your repository's `main` branch. Put `index.html`, the CSS, and the JavaScript modules at the repository root. Include the hidden `.nojekyll` file if your upload method shows it.
3. In the repository, open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select **main** and **/(root)**, and save.
4. Open the address shown on the **Pages** settings screen once GitHub finishes publishing.

[GitHub Pages publishing documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

To preview locally, run `python3 -m http.server 8000` from the extracted folder, then open `http://localhost:8000/`.

## Transcribe a recording

1. Drop an MP3, MP4, WAV, M4A, or other supported audio file into the import panel. For MP4, the browser decodes the audio track. Codec support varies across browsers. If a file fails to decode, try a WAV or MP3 copy. Each clip can be up to 15 minutes and 150 MB.
2. Choose **Full mix** for one combined recording. For isolated recordings, add each file and choose its label, such as **Guitar stem**, **Bass stem**, **Keys stem**, **Vocal stem**, or **Drums or cajon stem**.
3. Select **Transcribe audio**. Choose a part and switch between **Staff**, **Tab** where available, and **Notes**. Adjust tempo, meter, and note grid. In **Notes**, edit start times, lengths, pitches, or cajon voices. Use the player to check against the source.
4. Choose **Export** for MusicXML, MIDI, or a text chart. Use the print button to print the selected part or save it as a PDF through your browser. Export any edits you want to keep before reloading the page or running another transcription.

The **YouTube** tab keeps a video link as a reference while you work. Import a local copy for transcription. You can download a copy of a video you uploaded through YouTube Studio when eligible.

[YouTube Studio download instructions](https://support.google.com/youtube/answer/56100/)

## Read the slaptop cajon chart

| Voice | Tab line | Chart meaning |
| --- | --- | --- |
| S — Snare | Top | Bright attack |
| M — Mid | Middle | Middle tone |
| B — Bass | Bottom | Low thump |

A mixed song can contain overlapping attacks, cymbals, and loud pitched instruments that the browser maps to the wrong voice. Isolated drums or cajon recordings generally give a cleaner chart. Edit a hit's voice in **Notes** to correct it.

## Transcription details

- A full mix yields low, middle, and high pitch ranges plus a percussion-to-cajon arrangement. Pitch ranges can overlap actual guitar, keyboard, vocals, or other instruments. Upload isolated stems when you need parts for specific instruments.
- Guitar and bass tabs infer playable positions in standard tuning. Audio alone cannot tell which string a performer used when the same pitch is available in multiple places.
- Tempo, note lengths, and percussion voices are estimates. Check the output against your recording, especially for dense mixes, swing, changing tempo, or free-time passages.
