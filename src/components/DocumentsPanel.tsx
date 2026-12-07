import {useRef, useState} from 'react';
import {Download, FileText, Trash2, Upload} from 'lucide-react';
import type {DocumentItem} from '../types.ts';
import {apiFetch, formatBytes, formatDateTime, getStoredSessionToken} from '../utils/format.ts';
import {EmptyBox, Panel} from './SharedUI.tsx';

const MAX_BYTES = 5 * 1024 * 1024;

export function DocumentsPanel({
  documents,
  canDeleteAll,
  hint,
  onChanged,
}: {
  documents: DocumentItem[];
  canDeleteAll: boolean;
  hint: string;
  onChanged: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleFileSelect(file: File) {
    if (file.size > MAX_BYTES) {
      setMessage('File exceeds 5 MB upload limit.');
      return;
    }
    setUploading(true);
    setMessage(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result ?? '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch('/api/documents', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fileName: file.name,
          sizeBytes: file.size,
          mimeType: file.type || null,
          contentBase64: base64,
        }),
      });
      if (!res.ok) throw new Error('Upload failed');
      setMessage(`${file.name} uploaded.`);
      onChanged();
    } catch {
      setMessage('Could not upload document. Please try again.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function handleDownload(doc: DocumentItem) {
    setMessage(null);
    try {
      const token = getStoredSessionToken();
      const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}/download`, {
        headers: token ? {'x-session-token': token} : {},
        credentials: 'include',
      });
      if (!res.ok) {
        setMessage('You do not have permission to open this file.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setMessage('Could not download the file.');
    }
  }

  async function handleDelete(doc: DocumentItem) {
    setMessage(null);
    try {
      const res = await apiFetch(`/api/documents/${encodeURIComponent(doc.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Delete failed');
      onChanged();
    } catch {
      setMessage('Could not delete document.');
    }
  }

  return (
    <Panel
      title="Documents"
      hint={hint}
      action={
        <>
          <input
            ref={inputRef}
            type="file"
            aria-label="Choose a document to upload"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileSelect(file);
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-[#EAB308] px-4 py-2 text-xs font-semibold text-[#181614] transition-colors hover:bg-[#FACC15] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Upload className="size-3.5" />
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </>
      }
    >
      {message ? (
        <p className="mb-3 rounded border border-[#FFF0DC]/10 bg-[#181614] px-3 py-2 text-xs text-[#F5EFE6]">
          {message}
        </p>
      ) : null}

      {documents.length === 0 ? (
        <EmptyBox>No documents uploaded yet.</EmptyBox>
      ) : (
        <ul className="divide-y divide-[#FFF0DC]/10">
          {documents.map((doc) => (
            <li
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 items-center gap-3">
                <FileText className="size-4 shrink-0 text-[#EAB308]" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#F5EFE6]">{doc.fileName}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#A89F91]">
                    <span>{doc.mine ? 'You' : doc.ownerName}</span>
                    {doc.ownerRole === 'admin' ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#EAB308]">shared by admin</span>
                      </>
                    ) : null}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{formatBytes(doc.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTime(doc.createdAt)}</span>
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  aria-label={`Download ${doc.fileName}`}
                  onClick={() => void handleDownload(doc)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#FFF0DC]/15 bg-[#181614] px-3 py-1.5 text-xs text-[#F5EFE6] transition-colors hover:bg-[#2C2824]"
                >
                  <Download className="size-3.5" />
                  Open
                </button>
                {doc.mine || canDeleteAll ? (
                  <button
                    type="button"
                    aria-label={`Delete ${doc.fileName}`}
                    onClick={() => void handleDelete(doc)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#EF4444]/30 bg-[#181614] px-3 py-1.5 text-xs text-[#F87171] transition-colors hover:bg-[#EF4444]/10"
                  >
                    <Trash2 className="size-3.5" />
                    Delete
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
