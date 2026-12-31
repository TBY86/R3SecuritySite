// The two things a reader can do with an entry: their names, their drawings and how they move. Everything about them is
// in this file. To make the second one a tomato, or anything else, change its words, its drawing and its play here.
// js/blog.js makes the buttons and counts; the server knows them only as "up" and "down".
//   press, pressed   the words on the button, before and after
//   one, many        after a number: 1 spin, 12 spins
//   most             the heading on the blog's front page
//   play(button, calm)   what is seen. calm: the reader asked for less motion, so nothing moves
window.r3Reactions = (function () {
  "use strict";

  // The fan of a graphics card: a square frame, a ring, nine curved blades, a hub. Around 0,0, so that it turns on its middle.
  var blades = "";
  for (var n = 0; n < 9; n++) blades += '<path transform="rotate(' + n * 40 + ')" d="M-2.5-7C-6-13-5-20 2-25.5 6.5-25.5 9.5-24 11-22.5 4-19 2.5-13 3.5-6.5z"/>';
  var fan = '<svg viewBox="-32 -32 64 64" aria-hidden="true" focusable="false">'
    + '<path d="M-31-31H31V31H-31z" fill="none" stroke="currentColor" stroke-width="2"/>'
    + '<circle r="28" fill="none" stroke="currentColor" stroke-width="2"/>'
    + '<g fill="currentColor" data-blades>' + blades + '</g>'
    + '<circle r="7.5" fill="currentColor"/><circle r="4" fill="none" stroke="var(--back)" stroke-width="1.5"/>'
    + '<path d="M-27-27h.01M27-27h.01M-27 27h.01M27 27h.01" stroke="currentColor" stroke-width="4"/></svg>';

  // A page whose middle has slipped sideways.
  var glitch = '<svg viewBox="-32 -32 64 64" aria-hidden="true" focusable="false">'
    + '<path d="M-22-10V-29H22V-10M-22 10V29H22V10" fill="none" stroke="currentColor" stroke-width="3"/>'
    + '<path d="M-31-9H13V9H-31z" fill="currentColor"/><path d="M18-9H31M20 0H27M18 9H31M-14-19H14M-14 19H6" stroke="currentColor" stroke-width="3"/></svg>';

  // Speeds up for a second, runs, and takes its time to stop, as a real one does. Degrees for each second; never faster
  // than the eye can follow from one picture of the screen to the next.
  function spin(button, calm) {
    var part = button.querySelector("[data-blades]");
    if (calm || !part) return;
    if (part.stop) part.stop();
    var angle = part.angle || 0, start = 0, last = 0, going = true;
    part.stop = function () { going = false; };
    function speed(time) {
      if (time < 1) return 900 * time * time;
      if (time < 1.8) return 900;
      if (time < 4.4) return 900 * Math.pow((4.4 - time) / 2.6, 2);
      return 0;
    }
    requestAnimationFrame(function turn(now) {
      if (!going) return;
      if (!start) start = last = now;
      var time = (now - start) / 1000;
      angle = (angle + speed(time) * Math.min(0.05, (now - last) / 1000)) % 360;
      last = now;
      part.angle = angle;
      part.setAttribute("transform", "rotate(" + angle.toFixed(1) + ")");
      if (time < 4.4) requestAnimationFrame(turn);
    });
  }

  // Everything marked data-glitch slips sideways and back: three jumps in one second and home again. Only places change by a
  // few pixels, never light and dark. Keep it at three: more than three flashes in a second can make a person ill.
  function slip(button, calm) {
    if (calm || !document.body.animate) return;
    Array.prototype.forEach.call(document.querySelectorAll("[data-glitch]"), function (part) {
      if (part.slip) part.slip.cancel();
      var cyan = "#80ded7", gold = "#fdd990";
      function at(x, lean, near, far) {
        return { transform: "translateX(" + x + "px) skewX(" + lean + "deg)", textShadow: near + "px 0 " + cyan + ", " + far + "px 0 " + gold };
      }
      part.slip = part.animate([at(-10, 6, 4, -4), at(8, -4, -5, 3), at(-5, 0, 3, -6), at(0, 0, 0, 0)].map(function (one) {
        one.easing = "steps(1, end)";   // it jumps from one place to the next and does not glide
        return one;
      }), { duration: 1000 });
    });
  }

  return {
    up: { press: "Spin the fan", pressed: "You spun the fan", one: "spin", many: "spins", most: "Most spun", drawing: fan, play: spin },
    down: { press: "Glitch it", pressed: "You glitched it", one: "glitch", many: "glitches", most: "Glitchiest", drawing: glitch, play: slip }
  };
})();
