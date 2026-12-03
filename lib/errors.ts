export class UpstreamError extends Error {
  constructor(public service: string, message: string) {
    super(`${service}: ${message}`)
    this.name = 'UpstreamError'
  }
}
