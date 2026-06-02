import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

export interface UploadInput {
  name: string
  fileName: string
  sizeBytes: number
}

interface Props {
  onUpload?: (input: UploadInput) => void
}

export function UploadDropzone({ onUpload }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [dragging, setDragging] = useState(false)

  function selectFile(next: File | null) {
    setFile(next)
    if (next && !name.trim()) {
      setName(next.name.replace(/\.[^.]+$/, ''))
    }
  }

  function handleSubmit() {
    if (!file) return
    onUpload?.({
      name: name.trim() || file.name,
      fileName: file.name,
      sizeBytes: file.size,
    })
    setFile(null)
    setName('')
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5">
      <h2 className="text-base font-semibold mb-1">Upload a resume</h2>
      <p className="text-xs text-gray-500 mb-4">PDF, DOC, or DOCX.</p>

      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={e => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => {
          e.preventDefault()
          setDragging(false)
          selectFile(e.dataTransfer.files?.[0] ?? null)
        }}
        className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
          dragging ? 'border-emerald-400 bg-emerald-50' : 'border-gray-200 hover:bg-gray-50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.doc,.docx"
          className="hidden"
          onChange={e => selectFile(e.target.files?.[0] ?? null)}
        />
        {file ? (
          <p className="text-sm text-gray-700">
            <span className="font-medium">{file.name}</span>
            <span className="text-gray-400"> · {(file.size / 1024).toFixed(0)} KB</span>
          </p>
        ) : (
          <p className="text-sm text-gray-500">
            Drag &amp; drop a file here, or <span className="text-emerald-600 font-medium">browse</span>
          </p>
        )}
      </div>

      {file && (
        <div className="mt-4">
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Display name</label>
            <input
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. SWE Resume"
            />
          </div>
        </div>
      )}

      <div className="flex justify-end mt-4">
        <Button onClick={handleSubmit} disabled={!file}>Add resume</Button>
      </div>
    </div>
  )
}
