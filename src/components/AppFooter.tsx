interface AppFooterProps {
  compact?: boolean;
  className?: string;
}

export function AppFooter({ compact = false, className = '' }: AppFooterProps) {
  return (
    <footer
      className={`text-center text-slate-500 ${
        compact
          ? 'mt-5 pt-4 border-t border-slate-100 text-[11px] space-y-1'
          : 'mt-8 pt-4 pb-2 border-t border-slate-200/80 text-xs space-y-1'
      } ${className}`}
    >
      <p className="text-slate-600">
        Desarrollado por{' '}
        <strong className="font-semibold text-slate-800">Luis Javier Prieto Moral</strong> ·
        Asistido por <strong className="font-semibold text-slate-800">Gemini</strong>
      </p>
      <p className="text-[11px] text-slate-400">
        Seguimiento personal de salud cardiovascular · No sustituye el criterio médico profesional
      </p>
    </footer>
  );
}