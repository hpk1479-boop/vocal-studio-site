// Puts the page together: two tabs, one showing at a time.
import { Tabs } from './tabs.js';
import { scaleTab } from './scale-tab.js';
import { pitchTab } from './pitch-tab.js';
import { bindFit } from './fit.js';
import { fillHelp } from './help.js';

const $ = (id) => document.getElementById(id);
const app = document.querySelector('.app');

fillHelp({ scales: $('scale-help'), minutes: $('kept-minutes') });
const fit = bindFit(app, document.querySelector('.desk'));
new Tabs(
  [
    { id: 'scale', button: $('tab-scale'), panel: $('panel-scale'), tab: scaleTab },
    { id: 'pitch', button: $('tab-pitch'), panel: $('panel-pitch'), tab: pitchTab },
  ],
  {
    onChange: (id) => {
      app.dataset.tab = id; // the settings are the scales', so their button goes with them
      fit();
    },
  },
);
