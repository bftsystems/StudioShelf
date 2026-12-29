# Formcast AI download

Use the [Windows download page](https://bftsystems.github.io/StudioShelf/downloads/) to save **Formcast-AI-Windows-v3.zip**. Read [Windows setup](../docs/WINDOWS-AI.md) before installing. The website combines the binary files in the order recorded in package.js. The browser checks the complete ZIP against the release digest before offering it for download.

## Verify the archive

The v3 ZIP is 14,602,154 bytes. In PowerShell, run this from the folder containing the ZIP.

```powershell
Get-FileHash .\Formcast-AI-Windows-v3.zip -Algorithm SHA256
```

Expected SHA-256

```text
173cab713c667dc7b89ab0eb31aa248a7fbd422fac0947006e3944beb60681cf
```

## Inspect or recover the source locally

The ZIP includes the Windows launchers, Python bridge, local UI and Workshop sources. In a repository checkout with Node.js installed, run this from the downloads directory to reconstruct the original file without a browser.

```sh
node recover.cjs
```

The script verifies the checksum and refuses to overwrite an existing ZIP. Extract it to a separate directory. Model weights, user projects and runtime files are excluded from the public package.

When replacing the package, check the contents first. Split the new ZIP into 1,250,000-byte files, naming each with the first 14 characters of its SHA-256. Update the ordered list and complete digest in package.js, the filename and size on the page, this document and the setup guide together. Remove unused chunks after testing. Avoid adding the chunks to the offline app cache.
