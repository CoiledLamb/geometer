import './style.css';
import { GeometerApp } from './ui/app';

const mount = document.getElementById('app');
if (mount) {
  new GeometerApp(mount);
}
