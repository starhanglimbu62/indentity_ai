import React from 'react'

export default function FileUploader({ onFile }: { onFile: (f: File) => void }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-canvas p-4 transition hover:border-secondary/40 hover:bg-muted/40">
      <label className="block cursor-pointer text-sm font-semibold text-primary">
        Choose a document
        <input
          type="file"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) onFile(f)
          }}
          className="mt-2 block w-full cursor-pointer text-sm font-normal text-muted-foreground file:mr-4 file:rounded-lg file:border-0 file:bg-accent file:px-4 file:py-2 file:font-semibold file:text-white"
        />
      </label>
    </div>
  )
}
