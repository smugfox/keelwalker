import { createRoot } from 'react-dom/client';
import { type Game, startGame } from './game';
import { App } from './ui/App';
import './ui/style.css';

declare global {
  interface Window {
    /** Set once the game is running. For the smoke test and the console. */
    keelwalker?: Game;
  }
}

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const ui = document.querySelector<HTMLElement>('#ui');
if (!canvas || !ui) throw new Error('index.html is missing #view or #ui');

const root = createRoot(ui);
startGame(canvas).then(
  (game) => {
    root.render(<App game={game} />);
    window.keelwalker = game;
  },
  (error: unknown) => {
    console.error(error);
    root.render(<div className="failed">The game could not start. It needs a browser with WebGL 2.</div>);
  },
);
