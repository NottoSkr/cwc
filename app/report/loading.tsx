export default function Loading() {
  return (
    <main className="card center loading">
      <div className="spinner" aria-hidden />
      <h2>Scanning the chain…</h2>
      <p className="muted">Checking history, permissions and seller reports. This can take up to 30 seconds.</p>
    </main>
  )
}
