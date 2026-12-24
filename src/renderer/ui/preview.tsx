// Alle Bausteine auf einer Seite, nur mit `npm run dev`: http://localhost:5173/ui/preview.html
// Nicht im fertigen Spiel, weil der Build nur index.html kennt.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { getLanguage, onLanguageChange, setLanguage, t } from '../i18n'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { ErrorBoundary } from './ErrorBoundary'
import { focusFirst, moveFocus } from './keyboard'
import { LANE_COLORS, OPEN_COLOR } from './lanes'
import { List } from './List'
import { Panel } from './Panel'
import { Select } from './Select'
import { Slider } from './Slider'
import { TextField } from './TextField'
import './theme.css'
import { showToast, Toaster } from './Toast'

const songs = Array.from({ length: 1000 }, (_, i) => ({ id: `song${i}`, title: `Song ${i + 1}`, artist: `Artist ${(i * 7) % 90}` }))

function Crash(): never { throw new Error('Test error from the preview page') }

function Preview() {
  const language = useSyncExternalStore(onLanguageChange, getLanguage)
  const [selectedId, setSelectedId] = useState('song0')
  const [volume, setVolume] = useState(0.8)
  const [difficulty, setDifficulty] = useState<'easy' | 'hard' | 'expert'>('easy')
  const [name, setName] = useState('')
  const [open, setOpen] = useState(false)
  const [crashed, setCrashed] = useState(false)

  useEffect(() => {
    focusFirst()
    window.addEventListener('keydown', moveFocus)
    return () => window.removeEventListener('keydown', moveFocus)
  }, [])

  return (
    <ErrorBoundary onBack={() => setCrashed(false)}>
      {crashed && <Crash />}
      <main className="screen" style={{ display: 'grid', grid: 'minmax(0, 1fr) / 1fr 1fr 1fr', alignItems: 'stretch' }}>
        <Panel title="Button, Dialog, Toast">
          <Button primary onClick={() => setOpen(true)}>Open dialog</Button>
          <Button onClick={() => showToast('Room code copied')}>Show toast</Button>
          <Button onClick={() => showToast('Connection lost', 'error')}>Show error toast</Button>
          <Button aria-disabled>Disabled, still focusable</Button>
          <Button disabled>Disabled</Button>
          <Button onClick={() => setCrashed(true)}>Crash this screen</Button>
          <p className="muted">Muted text</p>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {[...LANE_COLORS, OPEN_COLOR].map((color) => <span key={color} style={{ width: '2rem', height: '1rem', background: color }} />)}
          </div>
        </Panel>
        <Panel title="Select, Slider, TextField">
          <Select
            label={t('common.settings')} value={language} onChange={setLanguage}
            options={[{ value: 'de', label: 'Deutsch' }, { value: 'en', label: 'English' }]}
          />
          <Select
            label="Difficulty" value={difficulty} onChange={setDifficulty}
            options={[{ value: 'easy', label: 'Easy' }, { value: 'hard', label: 'Hard (not in this song)', disabled: true }, { value: 'expert', label: 'Expert' }]}
          />
          <Slider label="Volume" value={volume} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)} %`} onChange={setVolume} />
          <TextField label="Player name" value={name} maxLength={20} placeholder="Name" onChange={setName} />
          <TextField label="Server" value="http://example.org" error="Must start with ws:// or wss://" onChange={() => {}} />
        </Panel>
        <Panel title="List with 1000 entries">
          <List
            label="Songs" items={songs} selectedId={selectedId} onSelect={(song) => setSelectedId(song.id)}
            onActivate={(song) => showToast(`Start: ${song.title}`)}
            renderItem={(song) => <>{song.title} <span className="muted">{song.artist}</span></>}
          />
        </Panel>
      </main>
      {open && (
        <Dialog title="Leave the room?" onClose={() => setOpen(false)}>
          <p>The other players keep playing without you.</p>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <Button onClick={() => setOpen(false)}>Stay</Button>
            <Button primary onClick={() => { showToast('You left the room'); setOpen(false) }}>Leave room</Button>
          </div>
        </Dialog>
      )}
      <Toaster />
    </ErrorBoundary>
  )
}

createRoot(document.getElementById('root')!).render(<Preview />)
