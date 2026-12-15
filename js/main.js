'use strict';
/* Entry point. Checks for WebGL2, then loads the other scripts in order.
   They are plain scripts, not modules, so they share top-level names and the page also
   works when index.html is opened straight from disk. */

const $ = s => document.querySelector(s);
const canvas = $('#gl');
const gl = canvas.getContext('webgl2', {antialias:false, alpha:false, powerPreference:'high-performance'});

if(!gl){
  $('#err').hidden = false;
} else {
  for(const name of ['state', 'audio', 'patterns', 'shaders', 'renderer', 'atmosphere', 'camera', 'frame', 'xr', 'ui', 'favs', 'studio']){
    const el = document.createElement('script');
    el.src = 'js/' + name + '.js';
    el.async = false;                 /* keep execution in list order */
    document.body.appendChild(el);
  }
}
