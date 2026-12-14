/**
 * Downloads the server-provided support manual as a clean .txt file on the user's computer.
 */
export function downloadSupportManualTxt(
  manualText: string,
  filename = 'Manual_Suporte_Truesoft.txt'
) {
  // Use CRLF for Windows compatibility
  const normalizedText = manualText.replace(/\r?\n/g, '\r\n');
  const blob = new Blob([normalizedText], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
}
