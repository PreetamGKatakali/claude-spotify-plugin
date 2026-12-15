// Windows PowerShell 5.1, which ships with Windows 10 and 11. The script goes in as
// -EncodedCommand (base64 of its UTF-16LE text), so no quoting reaches a command line;
// anything secret goes in on standard input, never in the arguments.
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Base64 of the script's UTF-16LE bytes, as -EncodedCommand reads it. */
export function encodeCommand(script: string): string {
  const bytes: number[] = []
  for (let i = 0; i < script.length; i++) {
    const unit = script.charCodeAt(i)
    bytes.push(unit & 0xff, unit >> 8)
  }
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += BASE64.charAt((n >> 18) & 63) + BASE64.charAt((n >> 12) & 63)
    out += i + 1 < bytes.length ? BASE64.charAt((n >> 6) & 63) : '='
    out += i + 2 < bytes.length ? BASE64.charAt(n & 63) : '='
  }

  return out
}

// Started from PowerShell 7 (a common terminal), Windows PowerShell inherits a PSModulePath
// that points at PowerShell 7's modules, which it can't load ("the module could not be
// loaded", for ConvertTo-SecureString). Each script first points it at its own modules.
const OWN_MODULES = "$env:PSModulePath = Join-Path $PSHOME 'Modules'"

/** The command line that runs `script` in Windows PowerShell, without the person's profile. */
export function powershell(script: string): string[] {
  const whole = `${OWN_MODULES}\n${script}`

  return ['powershell.exe', '-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encodeCommand(whole)]
}
