import type { Metadata } from 'next';
import Link from 'next/link';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Xadrez',
  description: 'Partidas contra o computador, locais e online, com relógio e lances válidos.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <div className="app">
          <header className="topbar">
            <Link href="/" className="brand">
              Xadrez
            </Link>
            <nav>
              <Link href="/computador">Computador</Link>
              <Link href="/local">Local</Link>
              <Link href="/online">Online</Link>
            </nav>
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
