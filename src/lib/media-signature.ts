/**
 * File-signature checks for uploaded media.
 *
 * Upload handlers already allowlist the client-declared MIME type, but the
 * declared `File.type` is attacker-controlled. Verifying the leading bytes of
 * the file against the declared type stops HTML/SVG/executable content from
 * being stored under an image, video, audio or document MIME type.
 *
 * Text formats (text/plain, text/csv), generic binary downloads and unknown
 * document MIME types have no reliable magic number; they are reported as
 * "unverifiable" so document uploads keep working while active web content is
 * rejected by the upload route's type/extension blocklist and the media proxy
 * is served with `nosniff` + a sandbox CSP.
 */

export type MediaSignatureStatus = 'valid' | 'invalid' | 'unverifiable'

function startsWithBytesAt(buffer: Buffer, offset: number, bytes: number[]): boolean {
  if (offset < 0 || buffer.length < offset + bytes.length) return false
  for (let i = 0; i < bytes.length; i++) {
    if (buffer[offset + i] !== bytes[i]) return false
  }
  return true
}

function startsWithBytes(buffer: Buffer, bytes: number[]): boolean {
  return startsWithBytesAt(buffer, 0, bytes)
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

function isMpegProgramStream(buffer: Buffer): boolean {
  // MPEG program stream pack header (00 00 01 BA) or video sequence header (00 00 01 B3).
  for (let offset = 0; offset <= 4; offset++) {
    if (
      startsWithBytesAt(buffer, offset, [0x00, 0x00, 0x01, 0xba]) ||
      startsWithBytesAt(buffer, offset, [0x00, 0x00, 0x01, 0xb3])
    ) {
      return true
    }
  }
  return false
}

function isMpegTransportStream(buffer: Buffer): boolean {
  // MPEG-TS packets start with sync byte 0x47 every 188 bytes.
  const isTsPacket = (offset: number) => buffer.length > offset && buffer[offset] === 0x47
  if (
    isTsPacket(0) &&
    (buffer.length < 189 || isTsPacket(188)) &&
    (buffer.length < 377 || isTsPacket(376))
  ) {
    return true
  }
  // M2TS/BDAV packets carry a 4-byte timestamp before the 0x47 sync byte (192-byte stride).
  if (
    buffer.length >= 5 &&
    isTsPacket(4) &&
    (buffer.length < 197 || isTsPacket(196)) &&
    (buffer.length < 389 || isTsPacket(388))
  ) {
    return true
  }
  return false
}

/**
 * Classifies the buffer against the declared MIME type.
 * - `valid`: magic bytes match the declared type.
 * - `invalid`: the type has a known signature and the buffer does not match it.
 * - `unverifiable`: text/generic binary/unknown document types without a magic number.
 */
export function inspectMediaSignature(buffer: Buffer, contentType: string): MediaSignatureStatus {
  const type = (contentType || '').toLowerCase().split(';')[0].trim()

  switch (type) {
    case 'image/jpeg':
    case 'image/jpg':
      return startsWithBytes(buffer, [0xff, 0xd8, 0xff]) ? 'valid' : 'invalid'

    case 'image/png':
      return startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        ? 'valid'
        : 'invalid'

    case 'image/gif':
      return asciiAt(buffer, 0, 'GIF87a') || asciiAt(buffer, 0, 'GIF89a') ? 'valid' : 'invalid'

    case 'image/webp':
      return asciiAt(buffer, 0, 'RIFF') && asciiAt(buffer, 8, 'WEBP') ? 'valid' : 'invalid'

    case 'image/avif': {
      if (!isIsobmff(buffer)) return 'invalid'
      const header = buffer.subarray(0, 64)
      return header.includes(Buffer.from('avif')) || header.includes(Buffer.from('avis'))
        ? 'valid'
        : 'invalid'
    }

    case 'video/mp4':
    case 'video/m4v':
    case 'video/x-m4v':
    case 'video/quicktime':
    case 'video/3gpp':
    case 'video/3gpp2':
      return isIsobmff(buffer) ? 'valid' : 'invalid'

    case 'video/webm':
    case 'video/x-matroska':
      return isEbml(buffer) ? 'valid' : 'invalid'

    case 'video/x-msvideo':
    case 'video/avi':
      return asciiAt(buffer, 0, 'RIFF') && asciiAt(buffer, 8, 'AVI ') ? 'valid' : 'invalid'

    case 'video/ogg':
      return asciiAt(buffer, 0, 'OggS') ? 'valid' : 'invalid'

    case 'video/x-flv':
      return asciiAt(buffer, 0, 'FLV') ? 'valid' : 'invalid'

    case 'video/x-ms-wmv':
      return startsWithBytes(buffer, [0x30, 0x26, 0xb2, 0x75]) ? 'valid' : 'invalid'

    case 'video/mpeg':
      return isMpegProgramStream(buffer) ? 'valid' : 'invalid'

    case 'video/mp2t':
      return isMpegTransportStream(buffer) ? 'valid' : 'invalid'

    case 'audio/mpeg':
    case 'audio/mp3':
      // ID3 tag or raw MPEG audio frame sync.
      return asciiAt(buffer, 0, 'ID3') ||
        (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
        ? 'valid'
        : 'invalid'

    case 'audio/mp4':
    case 'audio/m4a':
    case 'audio/x-m4a':
      return isIsobmff(buffer) ? 'valid' : 'invalid'

    case 'audio/wav':
    case 'audio/x-wav':
      return asciiAt(buffer, 0, 'RIFF') && asciiAt(buffer, 8, 'WAVE') ? 'valid' : 'invalid'

    case 'audio/webm':
      return isEbml(buffer) ? 'valid' : 'invalid'

    case 'audio/ogg':
      return asciiAt(buffer, 0, 'OggS') ? 'valid' : 'invalid'

    case 'application/pdf':
      return asciiAt(buffer, 0, '%PDF') ? 'valid' : 'invalid'

    case 'application/zip':
    case 'application/x-zip-compressed':
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      return isZip(buffer) ? 'valid' : 'invalid'

    case 'application/msword':
    case 'application/vnd.ms-excel':
    case 'application/vnd.ms-powerpoint':
      // Classic Office binary (OLE2), RTF saved as .doc, OOXML/ZIP, or XML-based Office export
      return isOleCompoundFile(buffer) ||
        isZip(buffer) ||
        asciiAt(buffer, 0, '{\\rtf') ||
        asciiAt(buffer, 0, '<?xml')
        ? 'valid'
        : 'invalid'

    case 'application/x-rar-compressed':
    case 'application/vnd.rar':
      return asciiAt(buffer, 0, 'Rar!') ? 'valid' : 'invalid'

    case 'application/x-7z-compressed':
      return startsWithBytes(buffer, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]) ? 'valid' : 'invalid'

    case 'text/plain':
    case 'text/csv':
    case 'application/octet-stream':
      return 'unverifiable'

    default:
      return 'unverifiable'
  }
}

export function matchesMediaSignature(buffer: Buffer, contentType: string): boolean {
  return inspectMediaSignature(buffer, contentType) === 'valid'
}
