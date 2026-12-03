import { COPY } from '@/lib/copy'

export function Banner() {
  return (
    <div className="banner" role="note">
      <span aria-hidden>🔒</span> {COPY.banner}
    </div>
  )
}
