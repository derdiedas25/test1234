/** Testkomponente: drei Schalter in die richtige Stellung bringen (kennt weder Spielsteuerung noch Inventar) */
( () => {
  const component = {
    name: 'puzzle_toggle',
    ccm: 'https://ccmjs.github.io/ccm/versions/ccm-27.5.0.min.js',
    config: { "solution": [ true, false, true ], "description": "Bringe die Schalter in die richtige Stellung." },
    Instance: function () {
      const self = this;
      this.start = async () => {
        self.element.innerHTML = '';
        const p = document.createElement( 'p' ); p.textContent = self.description; self.element.appendChild( p );
        const boxes = self.solution.map( () => { const i = document.createElement( 'input' ); i.type = 'checkbox'; self.element.appendChild( i ); return i; } );
        const b = document.createElement( 'button' ); b.id = 'toggle-check'; b.textContent = 'Prüfen'; self.element.appendChild( b );
        b.addEventListener( 'click', () => {
          if ( boxes.every( ( x, i ) => x.checked === self.solution[ i ] ) ) self.onfinish && self.onfinish( { solved: true } );
        } );
      };
    }
  };
  let b="ccm."+component.name+(component.version?"-"+component.version.join("."):"")+".js";if(window.ccm&&null===window.ccm.files[b])return window.ccm.files[b]=component;(b=window.ccm&&window.ccm.components[component.name])&&b.ccm&&(component.ccm=b.ccm);"string"===typeof component.ccm&&(component.ccm={url:component.ccm});let c=(component.ccm.url.match(/(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)/)||[""])[0];if(window.ccm&&window.ccm[c])window.ccm[c].component(component);else{var a=document.createElement("script");document.head.appendChild(a);component.ccm.integrity&&a.setAttribute("integrity",component.ccm.integrity);component.ccm.crossorigin&&a.setAttribute("crossorigin",component.ccm.crossorigin);a.onload=function(){window.ccm[c].component(component);document.head.removeChild(a)};a.src=component.ccm.url}
})();
