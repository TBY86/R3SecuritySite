// Security: two tables become buttons and doors that open and shut. "Steal a password" has a button for each role, "Open a work order" one for each work order.
// Every word on a door comes from its table. Without this script the tables are read as they are.
(function () {
  "use strict";
  function make(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text) item.textContent = text;
    return item;
  }
  function button(className, press) {
    var item = make("button", className);
    item.type = "button";
    item.addEventListener("click", press);
    return item;
  }

  // A button for each column from "first" on, and a door for each row. show(column) puts that column on the doors, and says the line at its foot.
  function doorsFrom(box, name, first, press) {
    var table = box.querySelector("table"), heads = Array.prototype.slice.call(table.tHead.rows[0].cells);
    var picks = make("div", "picks"), list = make("ul", "doors"), said = make("p", "doors-said");
    picks.setAttribute("role", "group");
    picks.setAttribute("aria-label", name);
    said.setAttribute("role", "status");
    var buttons = heads.slice(first).map(function (head, index) {
      var pick = button("", function () { press(first + index); });
      pick.append.apply(pick, head.cloneNode(true).childNodes);
      picks.appendChild(pick);
      return pick;
    });
    var doors = Array.prototype.map.call(table.tBodies[0].rows, function (row) {
      var door = make("li", "door"), more = make("span"), state = make("b");
      door.append(make("h3", "", row.cells[0].textContent), more, state);
      list.appendChild(door);
      return function (column) {
        var words = row.cells[column].textContent, end = words.indexOf(".");
        door.classList.toggle("open", words.indexOf("Open") === 0);
        state.textContent = words.slice(0, end);
        more.textContent = words.slice(end + 1).trim();
      };
    });
    return {
      picks: picks, list: list, said: said,
      show: function (column, foot) {
        buttons.forEach(function (pick, index) { pick.setAttribute("aria-pressed", String(first + index === column)); });
        doors.forEach(function (door) { door(column); });
        said.textContent = table.tFoot.rows[foot || 0].cells[column].textContent;
      }
    };
  }

  // Steal a password
  var roles = document.querySelector("[data-doors]");
  if (roles) {
    var stolen = doorsFrom(roles, "Whose password was stolen?", 1, function (column) { stolen.show(column); });
    stolen.show(1);
    roles.replaceWith(stolen.picks, stolen.list);
    document.querySelector("[data-doors-said]").prepend(stolen.said);
  }

  // Open a work order. The first column is for when none is open.
  var orders = document.querySelector("[data-work-orders]");
  if (orders) {
    var NONE = 1, order = 3, thief = false;
    var work = doorsFrom(orders, "Work orders", 2, function (column) { order = column; thief = false; draw(); });
    var close = button("btn btn-ink", function () { order = NONE; draw(); });
    var steal = button("btn btn-line", function () { thief = !thief; draw(); });
    var tools = make("p", "actions");
    close.textContent = "Close the work order";
    tools.append(close, steal);
    var draw = function () {
      work.show(order, thief ? 1 : 0);
      work.list.classList.toggle("thief", thief);
      close.setAttribute("aria-disabled", String(order === NONE));   // not "disabled": the keyboard keeps its place
      steal.textContent = thief ? "Give the password back" : "Now steal the password";
    };
    draw();
    orders.replaceWith(work.picks, work.list, work.said, tools);
  }
})();
