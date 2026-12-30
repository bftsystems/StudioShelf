# Formcast AI download

Use the [Windows download page](https://bftsystems.github.io/StudioShelf/downloads/) to save **Formcast-AI-Windows-v3.zip**. Read [Windows setup](../docs/WINDOWS-AI.md) before installing. The website combines the binary files in the order recorded in package.js. The browser checks the complete ZIP against the release digest before offering it for download.

## Update an existing v3 installation

If **Install-Figure-Model** reports `No module named 'start'`, use the [installer fix](https://bftsystems.github.io/StudioShelf/downloads/Formcast-Installer-Fix.zip). Extract the ZIP, replace only `Formcast-AI\install_figure.py` and rerun **Install-Figure-Model.cmd**. The full ZIP already includes this fix.

## Verify the archive

The v3 ZIP is 14,602,474 bytes. In PowerShell, run this from the folder containing the ZIP.

```powershell
Get-FileHash .\Formcast-AI-Windows-v3.zip -Algorithm SHA256
```

Expected SHA-256

```text
5163233c6486956468f5f681139c7ff2e691d5f240225553cca02cb337471ccf
```

## Inspect or recover the source locally

The ZIP includes the Windows launchers, Python bridge, local UI and Workshop sources. In a repository checkout with Node.js installed, run this from the downloads directory to reconstruct the original file without a browser.

```sh
node recover.cjs
```

The script verifies the checksum and refuses to overwrite an existing ZIP. Extract it to a separate directory. Model weights, user projects and runtime files are excluded from the public package.

When replacing the package, check the contents first. Split the new ZIP into chunks of about 1.25 MB, naming each with the first 14 characters of its SHA-256. Update the ordered list and complete digest in package.js, the filename and size on the page, this document and the setup guide together. Remove unused chunks after testing. Avoid adding the chunks to the offline app cache.
