import { useLocation } from 'react-router-dom'
import { PhotoDiary } from '../bludo/PhotoDiary'

export default function GalleryPage() {
  const { search } = useLocation()
  return <PhotoDiary endpoint="progress-photos" title="Поза" returnTo={'/progress' + search} />
}
