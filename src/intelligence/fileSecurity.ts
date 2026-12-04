/**
 * Defense-in-depth local file security validator for document & vehicle photo imports.
 *
 * Enforces:
 * 1. Strict file size bounds (non-empty, capped to prevent memory DoS).
 * 2. Strict extension & MIME allowlist + dangerous/double-extension rejection
 *    (blocks .html, .svg, .js, .exe, .bat, .ps1, .sh, .php, .apk, macros, etc.).
 * 3. Binary magic-byte signature verification (rejects spoofed extensions and
 *    executable binaries such as PE/MZ, ELF, Mach-O, WASM, ZIP/JAR/APK, shebang).
 * 4. Active-script & code-execution inspection inside PDFs (including PDF #XX
 *    name-hex obfuscation for /JavaScript, /JS, /Launch, /XFA, /RichMedia,
 *    /SubmitForm, /ImportData, dangerous /URI schemes, dangerous /EmbeddedFile),
 *    images (polyglot HTML/JS/PHP/SVG payloads), and plain text files.
 */

export type SafeUploadedFileKind = 'pdf' | 'jpeg' | 'png' | 'webp' | 'text';

export type FileSecurityRejectionCode =
  | 'empty_file'
  | 'file_too_large'
  | 'dangerous_extension'
  | 'unsupported_format'
  | 'dangerous_mime'
  | 'executable_binary'
  | 'magic_mismatch'
  | 'pdf_active_script'
  | 'embedded_script';

export type FileSecurityValidationResult =
  | {
      safe: true;
      detectedKind: SafeUploadedFileKind;
      canonicalMimeType: string;
    }
  | {
      safe: false;
      reasonCode: FileSecurityRejectionCode;
      detail: string;
    };

export class DocumentSecurityError extends Error {
  readonly reasonCode: FileSecurityRejectionCode;
  readonly detail: string;

  constructor(reasonCode: FileSecurityRejectionCode, detail: string) {
    super(detail);
    this.name = 'DocumentSecurityError';
    this.reasonCode = reasonCode;
    this.detail = detail;
  }
}

export const DEFAULT_MAX_DOCUMENT_BYTES = 25 * 1024 * 1024; // 25 MB

const DANGEROUS_EXTENSIONS = new Set([
  // Executables & native binaries
  'exe',
  'dll',
  'com',
  'msi',
  'msp',
  'scr',
  'pif',
  'cpl',
  'sys',
  'drv',
  'apk',
  'ipa',
  'app',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'elf',
  'so',
  'dylib',
  'wasm',
  'bin',
  'jar',
  'war',
  'ear',
  'class',
  // Scripts, shells & active web documents
  'js',
  'mjs',
  'cjs',
  'ts',
  'jsx',
  'tsx',
  'html',
  'htm',
  'xhtml',
  'mhtml',
  'mht',
  'shtml',
  'svg',
  'svgz',
  'xml',
  'xsl',
  'xslt',
  'php',
  'phtml',
  'php5',
  'py',
  'pyc',
  'pyw',
  'rb',
  'pl',
  'cgi',
  'sh',
  'bash',
  'zsh',
  'csh',
  'ksh',
  'fish',
  'bat',
  'cmd',
  'ps1',
  'psm1',
  'psd1',
  'vbs',
  'vbe',
  'vba',
  'wsf',
  'wsh',
  'hta',
  'jse',
  'reg',
  'inf',
  'lnk',
  'url',
  'scf',
  'command',
  'workflow',
  // Macro-enabled office formats & archives
  'docm',
  'xlsm',
  'pptm',
  'dotm',
  'xltm',
  'potm',
  'xlam',
  'ppam',
  'zip',
  'rar',
  '7z',
  'tar',
  'gz',
  'iso',
]);

const ALLOWED_EXTENSION_MAP: Record<string, SafeUploadedFileKind> = {
  pdf: 'pdf',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  png: 'png',
  webp: 'webp',
  txt: 'text',
};

const CANONICAL_MIME_BY_KIND: Record<SafeUploadedFileKind, string> = {
  pdf: 'application/pdf',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  text: 'text/plain',
};

const DANGEROUS_MIME_RE =
  /javascript|ecmascript|html|svg|xml|x-msdownload|x-msdos|x-executable|x-dosexec|x-mach-binary|x-elf|x-sh|x-shellscript|x-bat|x-powershell|x-php|x-python|x-java-archive|android\.package-archive|macroenabled|wasm/i;

function bytesToLatin1(bytes: Uint8Array, maxBytes = bytes.length): string {
  const limit = Math.min(bytes.length, maxBytes);
  const chunks: string[] = [];
  const step = 0x8000;
  for (let i = 0; i < limit; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, limit));
    chunks.push(String.fromCharCode(...slice));
  }
  return chunks.join('');
}

function hasPrefix(bytes: Uint8Array, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

function detectExecutableBinaryHeader(bytes: Uint8Array): string | null {
  if (bytes.length < 2) return null;
  // ELF executable (\x7FELF)
  if (hasPrefix(bytes, [0x7f, 0x45, 0x4c, 0x46])) return 'ELF executable';
  // Mach-O 32/64 & universal binaries
  if (
    hasPrefix(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    hasPrefix(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    hasPrefix(bytes, [0xce, 0xfa, 0xed, 0xfe]) ||
    hasPrefix(bytes, [0xcf, 0xfa, 0xed, 0xfe]) ||
    hasPrefix(bytes, [0xca, 0xfe, 0xba, 0xbe])
  ) {
    return 'Mach-O / Java class binary';
  }
  // WebAssembly (\0asm)
  if (hasPrefix(bytes, [0x00, 0x61, 0x73, 0x6d])) return 'WebAssembly binary';
  // ZIP / JAR / APK / Macro container (PK\x03\x04)
  if (hasPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) return 'ZIP/JAR/APK archive';
  // Shebang script (#!)
  if (hasPrefix(bytes, [0x23, 0x21])) return 'Shell shebang script';
  // Windows PE / DOS MZ executable
  if (hasPrefix(bytes, [0x4d, 0x5a])) {
    const headerSample = bytesToLatin1(bytes, Math.min(bytes.length, 4096));
    if (
      headerSample.includes('PE\0\0') ||
      headerSample.includes('This program cannot be run in DOS mode') ||
      bytes.subarray(0, Math.min(bytes.length, 64)).includes(0x00)
    ) {
      return 'Windows PE/MZ executable';
    }
  }
  return null;
}

function detectBinaryMagicKind(bytes: Uint8Array): SafeUploadedFileKind | null {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (hasPrefix(bytes, [0xff, 0xd8, 0xff])) {
    return 'jpeg';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    hasPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  // PDF: %PDF- within leading header (strictly at start or after harmless BOM/whitespace)
  const head = bytesToLatin1(bytes, Math.min(bytes.length, 1024));
  const pdfIdx = head.indexOf('%PDF-');
  if (pdfIdx !== -1) {
    const prefix = head.slice(0, pdfIdx);
    // Reject polyglot PDFs prepended with HTML, scripts, or binary executable headers
    if (/^[\s\xef\xbb\xbf]*$/.test(prefix)) {
      return 'pdf';
    }
  }
  return null;
}

/**
 * Decodes PDF #XX hexadecimal escape sequences inside PDF /Name tokens
 * (e.g. "/J#61vaScript" -> "/JavaScript", "/#4AS" -> "/JS").
 */
function normalizePdfNameEscapes(rawLatin1: string): string {
  return rawLatin1.replace(/\/([A-Za-z0-9_#.-]{1,64})/g, (full, namePart: string) => {
    if (!namePart.includes('#')) return full;
    const decoded = namePart.replace(/#([0-9A-Fa-f]{2})/g, (_m, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    );
    return `/${decoded}`;
  });
}

function inspectPdfForActiveScripts(bytes: Uint8Array): string | null {
  const raw = bytesToLatin1(bytes);
  const normalized = normalizePdfNameEscapes(raw);

  // 1. JavaScript actions & scripts (/JavaScript, /S /JS, /JS (...), /JS <...>, /JS 12 0 R)
  if (/\/JavaScript(?![A-Za-z0-9_])/i.test(normalized)) {
    return 'PDF contains /JavaScript action';
  }
  if (/\/S\s*\/JS(?![A-Za-z0-9_])/i.test(normalized)) {
    return 'PDF contains /S /JS script action';
  }
  if (/\/JS\s*(?:\(|<|\d+\s+\d+\s+R\b)/i.test(normalized)) {
    return 'PDF contains /JS script payload';
  }

  // 2. OS command launch, XFA active forms, Flash/RichMedia, external submission/data import
  if (/\/Launch(?![A-Za-z0-9_])/i.test(normalized)) {
    return 'PDF contains /Launch command execution action';
  }
  if (/\/XFA(?![A-Za-z0-9_])/i.test(normalized)) {
    return 'PDF contains /XFA active form script';
  }
  if (/\/(?:RichMedia|Flash)(?![A-Za-z0-9_])/i.test(normalized)) {
    return 'PDF contains embedded RichMedia/Flash active content';
  }
  if (/\/(?:SubmitForm|ImportData)(?![A-Za-z0-9_])/i.test(normalized)) {
    return 'PDF contains external form submission action';
  }

  // 3. Dangerous URI schemes inside PDF /URI actions
  if (
    /\/URI\s*\(\s*(?:javascript|vbscript|data|file)\s*:/i.test(normalized)
  ) {
    return 'PDF contains executable URI scheme';
  }

  // 4. Embedded files carrying executable or script extensions
  if (/\/EmbeddedFile(?![A-Za-z0-9_])/i.test(normalized)) {
    const fileSpecMatches = normalized.matchAll(
      /\/(?:UF|F)\s*\(([^)]{1,200})\)/g
    );
    for (const match of fileSpecMatches) {
      const embeddedName = match[1]?.toLowerCase() ?? '';
      const ext = embeddedName.split('.').pop() ?? '';
      if (DANGEROUS_EXTENSIONS.has(ext)) {
        return `PDF contains dangerous embedded file (.${ext})`;
      }
    }
  }

  // 5. Direct web/script execution snippets injected into PDF text/streams
  if (
    /<script[\s>]|<\?php\b|\bapp\.launchURL\s*\(|\bthis\.exportDataObject\s*\(|\bWScript\.Shell\b|\bActiveXObject\b/i.test(
      normalized
    )
  ) {
    return 'PDF contains embedded script payload';
  }

  return null;
}

function inspectImageForPolyglotScripts(bytes: Uint8Array): string | null {
  const raw = bytesToLatin1(bytes);
  if (/<script[\s>]/i.test(raw)) return 'Image contains embedded <script> tag';
  if (/<\?php\b/i.test(raw)) return 'Image contains embedded PHP code';
  if (/<!doctype\s+html\b|<html[\s>]/i.test(raw)) {
    return 'Image contains embedded HTML document';
  }
  if (/<svg[\s>][^]{0,400}(?:<script|\bon(?:load|error|click)\s*=)/i.test(raw)) {
    return 'Image contains active SVG script';
  }
  if (/(?:javascript|vbscript)\s*:/i.test(raw)) {
    return 'Image contains script URI payload';
  }
  if (/\b(?:WScript\.Shell|ActiveXObject|Invoke-Expression)\b/i.test(raw)) {
    return 'Image contains script execution payload';
  }
  return null;
}

function inspectTextForScripts(bytes: Uint8Array): string | null {
  // Reject NUL bytes (binary masquerading as .txt)
  for (let i = 0; i < Math.min(bytes.length, 8192); i += 1) {
    if (bytes[i] === 0x00) {
      return 'Text file contains binary NUL bytes';
    }
  }
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const trimmedStart = text.trimStart();

  if (trimmedStart.startsWith('#!')) {
    return 'Text file starts with executable shebang (#!)';
  }
  if (/<script[\s>]|<!doctype\s+html\b|<html[\s>]|<svg[\s>]|<\?php\b/i.test(text)) {
    return 'Text file contains HTML/SVG/PHP/script code';
  }
  if (/(?:javascript|vbscript)\s*:/i.test(text)) {
    return 'Text file contains executable script URI';
  }
  if (
    /\b(?:eval|Function)\s*\(|\bWScript\.Shell\b|\bActiveXObject\b|\bInvoke-Expression\b|\bStart-Process\b|\bpowershell(?:\.exe)?\s+-|\bcmd\.exe\b/i.test(
      text
    )
  ) {
    return 'Text file contains executable script instructions';
  }
  return null;
}

export function validateUploadedFileSecurity(params: {
  filename: string;
  mimeType?: string;
  bytes: Uint8Array;
  maxBytes?: number;
  allowPdf?: boolean;
  allowText?: boolean;
  allowImages?: boolean;
}): FileSecurityValidationResult {
  const {
    filename,
    mimeType = '',
    bytes,
    maxBytes = DEFAULT_MAX_DOCUMENT_BYTES,
    allowPdf = true,
    allowText = true,
    allowImages = true,
  } = params;

  if (bytes.byteLength === 0) {
    return {
      safe: false,
      reasonCode: 'empty_file',
      detail: 'Empty file rejected',
    };
  }

  if (bytes.byteLength > maxBytes) {
    return {
      safe: false,
      reasonCode: 'file_too_large',
      detail: `File exceeds maximum allowed size (${maxBytes} bytes)`,
    };
  }

  // 1. Check filename extensions (including double-extension disguises like "doc.pdf.exe" or "evil.js.pdf")
  const baseName = filename.split(/[\\/]/).pop()?.trim().toLowerCase() ?? '';
  const segments = baseName.split('.').filter(Boolean);
  if (segments.length >= 2) {
    for (const seg of segments.slice(1)) {
      if (DANGEROUS_EXTENSIONS.has(seg)) {
        return {
          safe: false,
          reasonCode: 'dangerous_extension',
          detail: `Dangerous file extension ".${seg}" is blocked`,
        };
      }
    }
  }

  // 2. Check declared MIME type against dangerous active/executable types
  const normalizedMime = mimeType.toLowerCase().trim();
  if (normalizedMime && DANGEROUS_MIME_RE.test(normalizedMime)) {
    return {
      safe: false,
      reasonCode: 'dangerous_mime',
      detail: `Dangerous MIME type "${normalizedMime}" is blocked`,
    };
  }

  // 3. Reject executable binary headers immediately regardless of filename
  const execHeader = detectExecutableBinaryHeader(bytes);
  if (execHeader) {
    return {
      safe: false,
      reasonCode: 'executable_binary',
      detail: `Executable binary detected (${execHeader})`,
    };
  }

  // 4. Determine expected kind from extension and/or MIME allowlist
  const lastExt = segments.length >= 2 ? (segments[segments.length - 1] ?? '') : '';
  let expectedKind: SafeUploadedFileKind | null =
    lastExt ? (ALLOWED_EXTENSION_MAP[lastExt] ?? null) : null;

  if (!expectedKind && normalizedMime) {
    if (normalizedMime === 'application/pdf') expectedKind = 'pdf';
    else if (normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') {
      expectedKind = 'jpeg';
    } else if (normalizedMime === 'image/png') expectedKind = 'png';
    else if (normalizedMime === 'image/webp') expectedKind = 'webp';
    else if (normalizedMime === 'text/plain') expectedKind = 'text';
  }

  if (!expectedKind) {
    return {
      safe: false,
      reasonCode: 'unsupported_format',
      detail: `Unsupported file format "${lastExt || normalizedMime || 'unknown'}"`,
    };
  }

  if (expectedKind === 'pdf' && !allowPdf) {
    return {
      safe: false,
      reasonCode: 'unsupported_format',
      detail: 'PDF is not allowed for this upload',
    };
  }
  if (expectedKind === 'text' && !allowText) {
    return {
      safe: false,
      reasonCode: 'unsupported_format',
      detail: 'Text files are not allowed for this upload',
    };
  }
  if (
    (expectedKind === 'jpeg' ||
      expectedKind === 'png' ||
      expectedKind === 'webp') &&
    !allowImages
  ) {
    return {
      safe: false,
      reasonCode: 'unsupported_format',
      detail: 'Image files are not allowed for this upload',
    };
  }

  // 5. Verify actual magic bytes match expected kind
  const magicKind = detectBinaryMagicKind(bytes);
  if (expectedKind === 'text') {
    if (magicKind !== null) {
      return {
        safe: false,
        reasonCode: 'magic_mismatch',
        detail: `Text file contains unexpected binary header (${magicKind})`,
      };
    }
    const textIssue = inspectTextForScripts(bytes);
    if (textIssue) {
      return {
        safe: false,
        reasonCode: 'embedded_script',
        detail: textIssue,
      };
    }
  } else {
    if (magicKind !== expectedKind) {
      return {
        safe: false,
        reasonCode: 'magic_mismatch',
        detail: `File signature does not match declared ${expectedKind.toUpperCase()} format`,
      };
    }

    if (magicKind === 'pdf') {
      const pdfIssue = inspectPdfForActiveScripts(bytes);
      if (pdfIssue) {
        return {
          safe: false,
          reasonCode: 'pdf_active_script',
          detail: pdfIssue,
        };
      }
    } else {
      const imgIssue = inspectImageForPolyglotScripts(bytes);
      if (imgIssue) {
        return {
          safe: false,
          reasonCode: 'embedded_script',
          detail: imgIssue,
        };
      }
    }
  }

  return {
    safe: true,
    detectedKind: expectedKind,
    canonicalMimeType: CANONICAL_MIME_BY_KIND[expectedKind],
  };
}
