/**
 * File-signature checks for uploaded media.
 *
 * Upload handlers already allowlist the client-declared MIME type, but the
 * declared `File.type` is attacker-controlled. Verifying the leading bytes of
 * the file against the declared type stops HTML/SVG/executable content from
 * being stored under an image, video, audio or document MIME type.
 *
 * Text formats (text/plain, text/csv) and generic binary downloads have no
 * magic number; they are served with `nosniff` by the authenticated media
 * proxy and are kept as-is.
 */

function startsWithBytes(buffer: Buffer, bytes: number[]): boolean {
  if (buffer.length < bytes.length) return false
  for (let i = 0; i < bytes.length; i++) {
    if (buffer[i] !== bytes[i]) return false
  }
  return true
}

function asciiAt(buffer: Buffer, offset: number, text: string): boolean {
  if (offset < 0 || buffer.length < offset + text.length) return false
  for (let i = 0; i < text.length; i++) {
    if (buffer[offset + i] !== text.charCodeAt(i)) return false
  }
  return true
}

function isIsobmff(buffer: Buffer): boolean {
  return (
    asciiAt(buffer, 4, 'ftyp') ||
    asciiAt(buffer, 4, 'moov') ||
    asciiAt(buffer, 4, 'mdat') ||
    asciiAt(buffer, 4, 'wide') ||
    asciiAt(buffer, 4, 'free')
  )
}

function isEbml(buffer: Buffer): boolean {
  return startsWithBytes(buffer, [0x1a, 0x45, 0xdf, 0xa3])
}

function isZip(buffer: Buffer): boolean {
  return startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04])
}

function isOleCompoundFile(buffer: Buffer): boolean {
  return startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
}

export function matchesMediaSignature(buffer: Buffer, contentType: string): boolean {
  const type = (contentType || '').toLowerCase().split(';')[0].trim()

  switch (type) {
    case 'image/jpeg':
    case 'image/jpg':
      return startsWithBytes(buffer, [0xff, 0xd8, 0xff])

    case 'image/png':
      return startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

    case 'image/gif':
      return asciiAt(buffer, 0, 'GIF87a') || asciiAt(buffer, 0, 'GIF89a')

    case 'image/webp':
      return asciiAt(buffer, 0, 'RIFF') && asciiAt(buffer, 8, 'WEBP')

    case 'image/avif': {
      if (!isIsobmff(buffer)) return false
      const header = buffer.subarray(0, 64)
      return header.includes(Buffer.from('avif')) || header.includes(Buffer.from('avis'))
    }

    case 'video/mp4':
    case 'video/m4v':
    case 'video/x-m4v':
    case 'video/quicktime':
    case 'video/3gpp':
    case 'video/3gpp2':
      return isIsobmff(buffer)

    case 'video/webm':
    case 'video/x-matroska':
      return isEbml(buffer)

    case 'video/x-msvideo':
    case 'video/avi':
      return asciiAt(buffer, 0, 'RIFF') && asciiAt(buffer, 8, 'AVI ')

    case 'video/ogg':
      return asciiAt(buffer, 0, 'OggS')

    case 'video/x-flv':
      return asciiAt(buffer, 0, 'FLV')

    case 'video/x-ms-wmv':
      return startsWithBytes(buffer, [0x30, 0x26, 0xb2, 0x75])

    case 'video/mpeg':
    case 'video/mp2t':
      return true

    case 'audio/mpeg':
    case 'audio/mp3':
      // ID3 tag or raw MPEG audio frame sync.
      return (
        asciiAt(buffer, 0, 'ID3') ||
        (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
      )

    case 'audio/mp4':
    case 'audio/m4a':
    case 'audio/x-m4a':
      return isIsobmff(buffer)

    case 'audio/wav':
    case 'audio/x-wav':
      return asciiAt(buffer, 0, 'RIFF') && asciiAt(buffer, 8, 'WAVE')

    case 'audio/webm':
      return isEbml(buffer)

    case 'audio/ogg':
      return asciiAt(buffer, 0, 'OggS')

    case 'application/pdf':
      return asciiAt(buffer, 0, '%PDF')

    case 'application/zip':
    case 'application/x-zip-compressed':
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      return isZip(buffer)

    case 'application/msword':
    case 'application/vnd.ms-excel':
    case 'application/vnd.ms-powerpoint':
      // Classic Office binary (OLE2), RTF saved as .doc, OOXML/ZIP, or XML-based Office export
      return (
        isOleCompoundFile(buffer) ||
        isZip(buffer) ||
        asciiAt(buffer, 0, '{\\rtf') ||
        asciiAt(buffer, 0, '<?xml')
      )

    case 'application/x-rar-compressed':
    case 'application/vnd.rar':
      return asciiAt(buffer, 0, 'Rar!')

    case 'application/x-7z-compressed':
      return startsWithBytes(buffer, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])

    case 'text/plain':
    case 'text/csv':
    case 'application/octet-stream':
      return true

    default:
      return false
  }
}
