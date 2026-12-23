# File uploads and downloads

The parts that are the same in every backend. The stack's own file, `uploads-stack.md`, has the code.
Source, read on 2026-12-23: OWASP's file upload cheat sheet.

An upload is a stranger's bytes under a stranger's name. Three things go wrong: the file runs or renders on our site, it
fills the disk or memory, or somebody else reads it.

## 1. Decide first

| Question | Default |
| --- | --- |
| Which types? | The shortest list the feature needs, by content: JPEG, PNG, WebP, PDF. Not SVG or HTML: both can carry scripts |
| How large, how many? | A limit per file, per request and per user in total. A product number, written down |
| Where? | Private object storage when the project has it, else a folder outside the web root on a volume with a backup. Never the container's own disk, never a public bucket |
| Through the server or directly to storage? | Through the server up to about 20 MB. Above that a presigned upload |
| Who may read? | The rule of the record the file belongs to, checked at every download |
| How long is it kept? | As long as the record. Deleting the record deletes the file and its previews |

## 2. Accepting

- Read the body as a stream with a running count, and stop at the limit. `Content-Length` is only a claim.
- Decide the type from the first bytes. The browser's `Content-Type` and the file extension are only claims too. Refuse
  what is not on the list.
- The name on disk is a random id made by the server. Keep the original name as text in the database, at most 255
  characters, and only for display.
- Write to a temporary place first, and move it when every check passed. A failed or cancelled upload leaves nothing.
- Store id, owner, type, size, SHA-256 and time in the database. A scheduled job removes files without a row and rows
  without a file.
- The route needs a session, the CSRF defence of the sign-in reference, a rate limit and a limit on uploads at the same time. Set the proxy's body limit to match.

## 3. Processing

- **Photos carry the place where they were taken** (EXIF). Images are decoded and written again before anybody else sees
  them, which removes the metadata and most hidden content. Keep the image library up to date and allow it few formats. Limit width times height before decoding
  (for example 50 million pixels): a small file can unpack to gigabytes.
- **A PDF can hold scripts, launch actions and other files,** and its first bytes do not show that. Hand it out only as a
  download. When other users open it, scan it, and rewrite it without active content if the risk is worth it.
- Archives and office documents: only when the feature needs them. Limit the number of entries and the unpacked size, and
  refuse entry names with `..` or an absolute path.
- Files that other people open (attachments) go through a scanner. ClamAV runs on the own server and is free. The file is
  not available until the scan is done; a broken scanner means "wait", not "clean".
- Converters run in a separate process or container without network access, with a time and memory limit.

## 4. Handing out

- Check access for this user and this file at every request. An id that is hard to guess is not a permission.
- `Content-Type` from the database (one of the list), `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment`
  and `Content-Security-Policy: default-src 'none'; sandbox`. Only re-encoded images may be `inline`.
- `Cache-Control: private`, so that no shared cache keeps a private file.
- Better still, use a separate domain for user content: then even a mistake cannot read the session.
- A presigned download address is valid for a few minutes and is created after the access check. It does not appear in
  logs.

## 5. Presigned uploads

- The server creates the address after the checks: a key it chose, the type, and the size. Use a POST policy with
  `content-length-range` where the storage has one; a plain presigned PUT does not limit the size unless the length is
  part of the signature.
- The file lands in a quarantine prefix that nobody can read. When the client reports that it is done, the server reads size
  and first bytes itself, processes the file and copies it to its final key.
- A lifecycle rule deletes what stays in quarantine for a day.

## 6. Records

Files are personal data more often than not: add them to the data inventory with a retention time (governance
`data-inventory`), and include them in access and deletion requests, and in the backup.

## 7. Tests the project keeps

- [ ] A file one byte over the limit gets 413, also without `Content-Length`, and leaves nothing on disk.
- [ ] HTML and SVG named `photo.png` with `Content-Type: image/png` are refused.
- [ ] The names `../../etc/passwd`, `a\r\nSet-Cookie: x` and `x".html` do no harm: not in the path, not in the headers.
- [ ] Another user gets 404 for the file, and nobody gets it without a session.
- [ ] The download has the headers of §4.
- [ ] A photo with GPS data comes back without it. An image with huge dimensions is refused before it is decoded.
- [ ] Deleting the record deletes the file.
