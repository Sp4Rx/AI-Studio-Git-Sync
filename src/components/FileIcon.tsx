import {
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Palette,
} from 'lucide-react';

interface FileIconProps {
  name: string;
  isFolder?: boolean;
  isOpen?: boolean;
  className?: string;
}

export function FileIcon({name, isFolder = false, isOpen = false, className = 'w-4 h-4 shrink-0'}: FileIconProps) {
  if (isFolder) {
    return isOpen ? (
      <FolderOpen className={`${className} text-amber-500 dark:text-amber-400`} aria-hidden="true" />
    ) : (
      <Folder className={`${className} text-amber-500 dark:text-amber-400`} aria-hidden="true" />
    );
  }

  const ext = name.split('.').pop()?.toLowerCase() || '';

  switch (ext) {
    case 'ts':
    case 'tsx':
      return <FileCode2 className={`${className} text-blue-600 dark:text-blue-400`} aria-hidden="true" />;
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return <FileCode2 className={`${className} text-amber-600 dark:text-amber-400`} aria-hidden="true" />;
    case 'json':
      return <FileJson className={`${className} text-emerald-600 dark:text-emerald-400`} aria-hidden="true" />;
    case 'html':
    case 'htm':
      return <Globe className={`${className} text-orange-600 dark:text-orange-400`} aria-hidden="true" />;
    case 'css':
    case 'scss':
    case 'sass':
      return <Palette className={`${className} text-sky-600 dark:text-sky-400`} aria-hidden="true" />;
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'svg':
    case 'webp':
    case 'ico':
      return <FileImage className={`${className} text-rose-600 dark:text-rose-400`} aria-hidden="true" />;
    case 'csv':
      return <FileSpreadsheet className={`${className} text-teal-600 dark:text-teal-400`} aria-hidden="true" />;
    default:
      return <FileText className={`${className} text-slate-500 dark:text-slate-400`} aria-hidden="true" />;
  }
}
