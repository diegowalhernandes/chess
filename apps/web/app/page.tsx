import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="home">
      <h1>Jogue uma partida</h1>
      <p className="lede">Aprenda os lances no tabuleiro, ou jogue contra o computador, no mesmo aparelho ou cada um no seu.</p>
      <div className="choices">
        <Link href="/aprender" className="choice">
          <strong>Aprender</strong>
          <span>Peças, xeque e mate, um lance de cada vez.</span>
        </Link>
        <Link href="/computador" className="choice">
          <strong>Contra o computador</strong>
          <span>Escolha a cor e o nível. O Stockfish responde neste navegador.</span>
        </Link>
        <Link href="/local" className="choice">
          <strong>No mesmo dispositivo</strong>
          <span>O tabuleiro gira para quem vai jogar.</span>
        </Link>
        <Link href="/online" className="choice">
          <strong>Online</strong>
          <span>Crie uma sala e mande o código para o oponente.</span>
        </Link>
      </div>
    </main>
  );
}
