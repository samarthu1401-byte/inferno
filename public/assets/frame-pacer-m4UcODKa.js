function u(l=60){const r=1e3/l;let e=null;return{ready(t){return e===null?(e=t+r,!0):t+.5<e?!1:(e+=r,e<t-r&&(e=t+r),!0)},reset(){e=null}}}export{u as c};
