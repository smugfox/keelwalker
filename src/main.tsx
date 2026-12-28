import { createRoot } from 'react-dom/client';
import { type GameControl, startGame } from './game';
import { Shell } from './ui/menus/Shell';
import { browserStorage, loadLoadout, loadVolume } from './ui/menus/model';
import './ui/style.css';

declare global {
  interface Window {
    /** Set once the game is running. For the smoke test and the console. */
    keelwalker?: GameControl;
  }
}

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const ui = document.querySelector<HTMLElement>('#ui');
if (!canvas || !ui) throw new Error('index.html is missing #view or #ui');

// Test and tool addresses go straight into the game with the default mech, as they always have.
const query = new URLSearchParams(location.search);
const direct = ['autopilot', 'scene', 'seed', 'look'].some((key) => query.has(key));

const root = createRoot(ui);
startGame(canvas, {
  volume: loadVolume(browserStorage()),
  ...(direct ? {} : { loadout: loadLoadout(browserStorage()), difficulty: 'normal', menu: true }),
}).then(
  (game) => {
    root.render(<Shell game={game} start={direct ? 'game' : 'title'} />);
    window.keelwalker = game;
  },
  (error: unknown) => {
    console.error(error);
    root.render(<div className="failed">The game could not start. It needs a browser with WebGL 2.</div>);
  },
);
