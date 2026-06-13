// ============================================================
// 全域 state
// ============================================================
let state = {
  settings: { ...DEFAULT_SETTINGS },
  checkins: {},      // { "2026-06-17": { taskKey: true, ... } }
  adhocTasks: {},     // { "2026-06-17": [ {time, title, ...} ] }
  weeklyPlans: {},     // { "2026-06-15": { weekStart, days, confirmedFor }, ... } keyed by Monday date
  cycleLog: {},        // { "2026-06-01": "start" | "period" | "end" }
  weatherLog: {},      // { "2026-06-17": "sunny" | "cloudy" | "rainy" }
  healthRecords: [],   // [ {date, a1c, vitd, trig, ldl} ]
  weightRecords: [],   // [ {date, weight} ]
  ingredients: null,   // null = not yet seeded; seeded from DEFAULT_INGREDIENTS on first load
  recipes: null,       // seeded from DEFAULT_RECIPES
  medications: null,   // seeded from DEFAULT_MEDICATIONS
};

const DAY_KEYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const DAY_LABELS = {Sun:'週日', Mon:'週一', Tue:'週二', Wed:'週三', Thu:'週四', Fri:'週五', Sat:'週六'};

// ============================================================
// Storage helpers (localStorage — works fully offline, per-device)
// ============================================================
const STORAGE_KEY = 'pcos-app-state';

async function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const loaded = JSON.parse(raw);
      state = { ...state, ...loaded };
    }
  } catch (e) {
    console.log('No saved state found, using defaults');
  }
  // seed mutable lists from defaults if not yet present
  if (!state.ingredients) state.ingredients = JSON.parse(JSON.stringify(DEFAULT_INGREDIENTS));
  if (!state.recipes) state.recipes = JSON.parse(JSON.stringify(DEFAULT_RECIPES));
  if (!state.medications) state.medications = JSON.parse(JSON.stringify(DEFAULT_MEDICATIONS));
  if (!state.weeklyPlans) state.weeklyPlans = {};
  // migrate old single-plan structure if present
  if (state.weeklyPlan && state.weeklyPlan.weekStart) {
    state.weeklyPlans[state.weeklyPlan.weekStart] = state.weeklyPlan;
    delete state.weeklyPlan;
  }
}

async function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error('Failed to save state', e);
  }
}

// ============================================================
// Date helpers
// ============================================================
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function dateToStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function getDayKey(date = new Date()) {
  return DAY_KEYS[date.getDay()];
}
function isWeekday(dayKey) {
  return !['Sat','Sun'].includes(dayKey);
}
function nowMinutes() {
  const d = new Date();
  return d.getHours()*60 + d.getMinutes();
}
function timeToMinutes(t) {
  // handles "08:00", "09:00-12:00", "18:00+"
  const start = t.split(/[-+]/)[0];
  const [h,m] = start.split(':').map(Number);
  return h*60+m;
}
function getMondayOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  d.setDate(d.getDate() + diff);
  return d;
}

// ============================================================
// Navigation
// ============================================================
function switchPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.getElementById(`page-${name}`).classList.add('active');
  document.querySelector(`.nav-item[data-page="${name}"]`).classList.add('active');

  if (name === 'today') renderToday();
  if (name === 'shopping') renderShopping();
  if (name === 'cycle') renderCycle();
  if (name === 'health') renderHealth();
  if (name === 'settings') renderSettings();
}

// ============================================================
// Init
// ============================================================
async function init() {
  await loadState();
  ensureWeeklyPlan();
  renderToday();
  registerServiceWorker();
}

document.addEventListener('DOMContentLoaded', init);

// ============================================================
// Weekly Plan Generation
// ============================================================
function recipesByTag(tag, mealType) {
  return state.recipes.filter(r => r.tags.includes(tag) && (r.mealType === mealType || r.mealType === 'either'));
}
function recipesByMealType(mealType) {
  return state.recipes.filter(r => r.mealType === mealType || r.mealType === 'either');
}
function recipeById(id) {
  return state.recipes.find(r => r.id === id);
}
function pickRandom(arr, exclude = []) {
  const pool = arr.filter(r => !exclude.includes(r.id));
  const usable = pool.length > 0 ? pool : arr;
  return usable[Math.floor(Math.random() * usable.length)];
}

// 產生一週菜色計劃
// 規則：
// - 放縱餐日（settings.cheatDay）：第一餐用放縱餐標籤的菜色
// - 補鐵餐 >= settings.ironMinPerWeek 次（跨整週14餐）
// - 其餘隨機，避免連續同一天兩餐重複，盡量避免連續兩天同菜色
function generateWeeklyPlan(weekStartDate) {
  const days = {};
  const ironRecipesFirst = recipesByTag('補鐵', 'first');
  const ironRecipesSecond = recipesByTag('補鐵', 'second');
  const cheatRecipes = state.recipes.filter(r => r.tags.includes('放縱餐'));
  const normalFirst = recipesByMealType('first').filter(r => !r.tags.includes('放縱餐'));
  const normalSecond = recipesByMealType('second').filter(r => !r.tags.includes('放縱餐'));

  const ironMin = state.settings.ironMinPerWeek || 3;
  let ironCount = 0;
  let lastUsed = [];

  // order days starting Monday for generation consistency
  const orderedDays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

  for (const dayKey of orderedDays) {
    let firstRecipe, secondRecipe;

    if (dayKey === state.settings.cheatDay) {
      firstRecipe = pickRandom(cheatRecipes.length ? cheatRecipes : normalFirst, lastUsed);
      secondRecipe = pickRandom(normalSecond, lastUsed);
    } else {
      // decide if this slot should be iron-rich to hit weekly minimum
      const remainingDays = orderedDays.indexOf(dayKey) === -1 ? 1 : (7 - orderedDays.indexOf(dayKey));
      const needIron = ironCount < ironMin;

      if (needIron && Math.random() < 0.5 && ironRecipesFirst.length) {
        firstRecipe = pickRandom(ironRecipesFirst, lastUsed);
        ironCount++;
      } else {
        firstRecipe = pickRandom(normalFirst, lastUsed);
        if (firstRecipe.tags.includes('補鐵')) ironCount++;
      }

      if (ironCount < ironMin && ironRecipesSecond.length) {
        secondRecipe = pickRandom(ironRecipesSecond, lastUsed.concat([firstRecipe.id]));
        ironCount++;
      } else {
        secondRecipe = pickRandom(normalSecond, lastUsed.concat([firstRecipe.id]));
        if (secondRecipe.tags.includes('補鐵')) ironCount++;
      }
    }

    days[dayKey] = { first: firstRecipe.id, second: secondRecipe.id };
    lastUsed = [firstRecipe.id, secondRecipe.id];
  }

  return {
    weekStart: dateToStr(weekStartDate),
    days,
  };
}

// 確保某週的計劃存在，若無則生成
function ensurePlanForWeek(mondayDate) {
  const mondayStr = dateToStr(mondayDate);
  if (!state.weeklyPlans) state.weeklyPlans = {};
  if (!state.weeklyPlans[mondayStr]) {
    state.weeklyPlans[mondayStr] = generateWeeklyPlan(mondayDate);
    saveState();
  }
  return state.weeklyPlans[mondayStr];
}

function getPlanForWeek(mondayDate) {
  return ensurePlanForWeek(mondayDate);
}

// 確保本週與（週六/週日時）下週的計劃都存在
function ensureWeeklyPlan() {
  const thisMonday = getMondayOfWeek(new Date());
  ensurePlanForWeek(thisMonday);

  // on Sat/Sun, proactively generate next week's plan for shopping prep
  const todayKey = getDayKey(new Date());
  if (todayKey === 'Sat' || todayKey === 'Sun') {
    const nextMonday = new Date(thisMonday);
    nextMonday.setDate(nextMonday.getDate() + 7);
    ensurePlanForWeek(nextMonday);
  }
}

// 採購頁/菜單確認用：週六週日顯示下週計劃，週一到週五顯示本週計劃
function getDisplayWeekMonday() {
  const thisMonday = getMondayOfWeek(new Date());
  const todayKey = getDayKey(new Date());
  if (todayKey === 'Sat' || todayKey === 'Sun') {
    const nextMonday = new Date(thisMonday);
    nextMonday.setDate(nextMonday.getDate() + 7);
    return nextMonday;
  }
  return thisMonday;
}

function regenerateWeek() {
  const monday = getDisplayWeekMonday();
  const mondayStr = dateToStr(monday);
  state.weeklyPlans[mondayStr] = generateWeeklyPlan(monday);
  saveState();
  renderShopping();
}

// ============================================================
// TODAY page
// ============================================================
function getTodayTasks() {
  const today = new Date();
  const dayKey = getDayKey(today);
  const template = isWeekday(dayKey) ? SCHEDULE_TEMPLATES.weekday : SCHEDULE_TEMPLATES.weekend;
  const plan = getPlanForWeek(getMondayOfWeek(today)).days[dayKey];
  const firstRecipe = recipeById(plan.first);
  const secondRecipe = recipeById(plan.second);
  const isCheatDay = dayKey === state.settings.cheatDay;

  // clone & fill template
  let tasks = template.map((t, idx) => {
    const task = { ...t, key: `tpl-${idx}` };
    if (task.title === '__MEAL_FIRST__') {
      task.title = firstRecipe.name;
      task.sub = firstRecipe.note || null;
      task.recipeId = firstRecipe.id;
      task.cat = isCheatDay && task.cat === '第一餐' ? '放縱餐' : task.cat;
      if (isCheatDay) task.isCheat = true;
    }
    if (task.title === '__MEAL_SECOND__') {
      task.title = secondRecipe.name;
      task.sub = secondRecipe.note || null;
      task.recipeId = secondRecipe.id;
    }
    if (task.title === '__SPORT__') {
      // deterministic per day so it doesn't change on re-render; only A/B exist
      const seed = (new Date()).getDate() % SPORT_OPTIONS.length;
      const chosen = SPORT_OPTIONS[seed];
      task.title = chosen.name;
      task.sub = chosen.sub;
    }
    // apply custom times from settings
    if (task.cat === '運動') {
      const st = state.settings.sportTime;
      if (st) {
        const [h, m] = st.split(':').map(Number);
        let endH = h, endM = m + 30;
        if (endM >= 60) { endM -= 60; endH += 1; }
        task.time = `${st}-${pad2(endH)}:${pad2(endM)}`;
      }
    }
    return task;
  });

  // medication tasks: one per active medication, grouped by reminder time
  const activeMeds = (state.medications || []).filter(m => m.active);
  const medByTime = {};
  activeMeds.forEach(m => {
    if (!medByTime[m.time]) medByTime[m.time] = [];
    medByTime[m.time].push(m);
  });
  Object.entries(medByTime).forEach(([time, meds]) => {
    const withMeal = meds.some(m => m.withMeal);
    // key is derived from the stable medication ids (sorted), not iteration order,
    // so a single medication's checkin history stays valid even if its time changes
    // relative to other medications.
    const key = `med-${meds.map(m => m.id).sort().join('-')}`;
    tasks.push({
      key,
      time,
      cat: '吃藥',
      title: meds.map(m => m.name).join(' + '),
      sub: withMeal ? '隨餐立刻服用' : null,
      icon: 'ti-pill',
      color: 'coral',
    });
  });


  // add ad-hoc tasks for today
  const dateStr = todayStr();
  const adhoc = state.adhocTasks[dateStr] || [];
  adhoc.forEach((a, idx) => {
    tasks.push({ ...a, key: `adhoc-${idx}`, cat: '臨時', color: 'pink', icon: 'ti-calendar-event', injected: true });
  });

  // sort by start time
  tasks.sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
  return { tasks, isCheatDay };
}

function pad2(n) {
  if (n < 0) n += 60;
  return String(n).padStart(2, '0');
}

function getCheckins(dateStr) {
  return state.checkins[dateStr] || {};
}

function toggleCheckin(taskKey) {
  const dateStr = todayStr();
  if (!state.checkins[dateStr]) state.checkins[dateStr] = {};
  state.checkins[dateStr][taskKey] = !state.checkins[dateStr][taskKey];
  saveState();
  renderToday();
}

function calcStreak(category) {
  // count consecutive days backward from today where this category was checked
  let streak = 0;
  let d = new Date();
  for (let i = 0; i < 365; i++) {
    const dateStr = dateToStr(d);
    const checkins = state.checkins[dateStr] || {};
    const hasCheckedCategory = Object.entries(checkins).some(([k, v]) => {
      if (!v) return false;
      if (k.startsWith('med-')) return category === '吃藥';
      if (k.startsWith('tpl-')) return categoryForTplKey(dateStr, k) === category;
      return false;
    });
    if (hasCheckedCategory) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function categoryForTplKey(dateStr, key) {
  // best-effort: reconstruct which template index maps to which category
  // Since templates are static per weekday/weekend, we can check both
  const idx = parseInt(key.split('-')[1], 10);
  const d = new Date(dateStr);
  const dayKey = getDayKey(d);
  const template = isWeekday(dayKey) ? SCHEDULE_TEMPLATES.weekday : SCHEDULE_TEMPLATES.weekend;
  return template[idx] ? template[idx].cat : null;
}

function countIronThisWeek() {
  const monday = getMondayOfWeek(new Date());
  const plan = getPlanForWeek(monday);
  let count = 0;
  Object.values(plan.days).forEach(p => {
    [p.first, p.second].forEach(rid => {
      const r = recipeById(rid);
      if (r && r.tags.includes('補鐵')) count++;
    });
  });
  return count;
}

function renderToday() {
  const { tasks, isCheatDay } = getTodayTasks();
  const dateStr = todayStr();
  const checkins = getCheckins(dateStr);

  // header date
  const d = new Date();
  const dayKey = getDayKey(d);
  document.getElementById('today-date').textContent = `${DAY_LABELS[dayKey]} ${d.getMonth()+1}/${d.getDate()}`;

  // stats
  const medStreak = calcStreak('吃藥');
  const ironCount = countIronThisWeek();
  const ironMin = state.settings.ironMinPerWeek || 3;
  document.getElementById('today-stats').textContent =
    `用藥 連續 ${medStreak} 天 · 本週補鐵 ${ironCount}/${ironMin}`;

  renderWeatherCard();

  // cheat day banner
  const cheatContainer = document.getElementById('cheat-banner-container');
  if (isCheatDay) {
    cheatContainer.innerHTML = `<div class="banner warning"><i class="ti ti-sparkles" aria-hidden="true"></i> 今天是你的放縱餐日，享受吧，明天再回到節奏。</div>`;
  } else {
    cheatContainer.innerHTML = '';
  }

  // now card: find current or next task
  const nowMin = nowMinutes();
  let currentTask = null, nextTask = null;
  for (const t of tasks) {
    const taskMin = timeToMinutes(t.time);
    if (taskMin <= nowMin && nowMin < taskMin + 60 && !checkins[t.key]) {
      currentTask = t;
    }
    if (taskMin > nowMin && !nextTask) {
      nextTask = t;
    }
  }
  const nowCardContainer = document.getElementById('now-card-container');
  if (currentTask) {
    nowCardContainer.innerHTML = `
      <div class="now-card">
        <p class="label">現在 · ${currentTask.cat}</p>
        <p class="title">${currentTask.title}</p>
        ${currentTask.sub ? `<p class="sub">${currentTask.sub}</p>` : ''}
      </div>`;
  } else if (nextTask) {
    const diff = timeToMinutes(nextTask.time) - nowMin;
    nowCardContainer.innerHTML = `
      <div class="now-card">
        <p class="label">${diff <= 60 ? `${diff}分鐘後` : `${nextTask.time}`} · ${nextTask.cat}</p>
        <p class="title">${nextTask.title}</p>
        ${nextTask.sub ? `<p class="sub">${nextTask.sub}</p>` : ''}
      </div>`;
  } else {
    nowCardContainer.innerHTML = '';
  }

  // timeline
  const timeline = document.getElementById('today-timeline');
  timeline.innerHTML = '';
  tasks.forEach(t => {
    const done = !!checkins[t.key];
    const isCurrent = currentTask && currentTask.key === t.key;
    const isCheatTask = t.isCheat;
    const row = document.createElement('div');
    row.className = 'task-row' + (isCurrent ? ' current' : '') + (isCheatTask ? ' cheat' : '');
    row.innerHTML = `
      <div class="time">${t.time}</div>
      <div class="task-icon ${isCheatTask ? 'amber' : t.color}"><i class="ti ${t.icon || 'ti-circle'}" aria-hidden="true"></i></div>
      <div class="task-body">
        <p class="task-cat">${t.cat}</p>
        <p class="task-title ${done ? 'done' : ''}">${t.title}</p>
        ${t.sub ? `<p class="task-sub">${t.sub}</p>` : ''}
      </div>
      <input type="checkbox" class="task-check" ${done ? 'checked' : ''} onchange="toggleCheckin('${t.key}')" />
    `;
    timeline.appendChild(row);
  });
}

// ============================================================
// Ad-hoc tasks
// ============================================================
function toggleAddForm() {
  const form = document.getElementById('add-form');
  form.style.display = form.style.display === 'none' ? 'block' : 'none';
}

function addAdHocTask() {
  const title = document.getElementById('add-title').value || '臨時事項';
  const start = document.getElementById('add-start').value;
  const end = document.getElementById('add-end').value;
  const dateStr = todayStr();

  if (!state.adhocTasks[dateStr]) state.adhocTasks[dateStr] = [];
  state.adhocTasks[dateStr].push({ time: `${start}-${end}`, title });

  // conflict detection: check overlap with any active medication time
  const startMin = timeToMinutes(start);
  const endMin = timeToMinutes(end);
  const msg = document.getElementById('conflict-msg');
  const activeMeds = (state.medications || []).filter(m => m.active);
  const conflicted = activeMeds.filter(m => {
    const medMin = timeToMinutes(m.time);
    return startMin <= medMin && medMin < endMin;
  });

  if (conflicted.length > 0) {
    const newTimeMin = endMin + 15 >= 1440 ? endMin + 15 - 1440 : endMin + 15;
    const newMedTime = `${pad2(Math.floor(newTimeMin/60))}:${pad2(newTimeMin%60)}`;
    msg.style.display = 'block';
    msg.textContent = `偵測到衝突：${conflicted.map(m=>m.name).join('、')} 提醒時間，建議延後至 ${newMedTime}（請至設定頁手動調整用藥時間）`;
  } else {
    msg.style.display = 'none';
  }

  saveState();
  document.getElementById('add-title').value = '';
  toggleAddForm();
  renderToday();
}

// ============================================================
// SHOPPING page (menu confirmation -> shopping list)
// ============================================================
function renderShopping() {
  const monday = getDisplayWeekMonday();
  const mondayStr = dateToStr(monday);
  const plan = getPlanForWeek(monday);
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);

  const thisMonday = getMondayOfWeek(new Date());
  const isNextWeek = mondayStr !== dateToStr(thisMonday);

  document.getElementById('shopping-week-label').textContent =
    `${monday.getMonth()+1}/${monday.getDate()} - ${sunday.getMonth()+1}/${sunday.getDate()}` +
    (isNextWeek ? ' (下週，備餐用)' : '');

  renderMenuPreview(plan, monday);

  // show shopping list section only if confirmed for this week
  const section = document.getElementById('shopping-list-section');
  if (plan.confirmedFor === plan.weekStart) {
    section.style.display = 'block';
    renderShoppingList(plan, monday);
  } else {
    section.style.display = 'none';
  }
}

function renderMenuPreview(plan, monday) {
  const menuPreview = document.getElementById('weekly-menu-preview');
  menuPreview.innerHTML = '';
  const orderedDays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  orderedDays.forEach(dayKey => {
    const dayPlan = plan.days[dayKey];
    const first = recipeById(dayPlan.first);
    const second = recipeById(dayPlan.second);
    const isCheat = dayKey === state.settings.cheatDay;
    const row = document.createElement('div');
    row.className = 'card';
    row.style.marginBottom = '8px';

    const mealRow = (label, recipe, slot) => `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin:4px 0;">
        <p style="font-size:13px; margin:0; flex:1;">${label}：${recipe.name} ${recipe.tags.map(t=>`<span class="tag tag-${t}">${t}</span>`).join('')}</p>
        <button onclick="swapRecipe('${dateToStr(monday)}','${dayKey}','${slot}')" style="font-size:12px; padding:4px 8px; flex-shrink:0;" aria-label="換一個">
          <i class="ti ti-refresh" aria-hidden="true"></i> 換一個
        </button>
      </div>
    `;

    row.innerHTML = `
      <div style="font-weight:500; margin-bottom:6px;">${DAY_LABELS[dayKey]}${isCheat ? ' <span class="tag tag-放縱餐">放縱餐日</span>' : ''}</div>
      ${mealRow('第一餐', first, 'first')}
      ${mealRow('第二餐', second, 'second')}
    `;
    menuPreview.appendChild(row);
  });
}

// swap a single meal slot, respecting the day's role (cheat day / iron-tag pool)
function swapRecipe(mondayStr, dayKey, slot) {
  const plan = state.weeklyPlans[mondayStr];
  const dayPlan = plan.days[dayKey];
  const currentRecipe = recipeById(dayPlan[slot]);
  const isCheatDay = dayKey === state.settings.cheatDay;

  let pool;
  if (isCheatDay && slot === 'first') {
    pool = state.recipes.filter(r => r.tags.includes('放縱餐'));
  } else if (currentRecipe.tags.includes('補鐵')) {
    // keep iron-rich to preserve the weekly minimum
    pool = recipesByTag('補鐵', slot);
  } else {
    pool = recipesByMealType(slot).filter(r => !r.tags.includes('放縱餐') && !r.tags.includes('補鐵'));
  }

  if (pool.length <= 1) {
    pool = recipesByMealType(slot).filter(r => !r.tags.includes('放縱餐'));
  }

  const newRecipe = pickRandom(pool, [currentRecipe.id]);
  dayPlan[slot] = newRecipe.id;

  // if shopping list was already confirmed, invalidate it since menu changed
  if (plan.confirmedFor === plan.weekStart) {
    plan.confirmedFor = null;
  }

  saveState();
  renderShopping();
}

function confirmMenuAndGenerateList() {
  const monday = getDisplayWeekMonday();
  const mondayStr = dateToStr(monday);
  const plan = state.weeklyPlans[mondayStr];
  plan.confirmedFor = plan.weekStart;
  saveState();
  renderShopping();
}

function renderShoppingList(plan, monday) {
  // aggregate ingredients from all 14 meals
  const ingredientCount = {};
  Object.values(plan.days).forEach(dayPlan => {
    [dayPlan.first, dayPlan.second].forEach(rid => {
      const recipe = recipeById(rid);
      if (!recipe) return;
      recipe.ingredientIds.forEach(iid => {
        ingredientCount[iid] = (ingredientCount[iid] || 0) + 1;
      });
    });
  });

  // group by store
  const byStore = {};
  Object.keys(ingredientCount).forEach(iid => {
    const ing = state.ingredients.find(i => i.id === iid);
    if (!ing) return;
    if (!byStore[ing.store]) byStore[ing.store] = [];
    byStore[ing.store].push(ing);
  });

  const listContainer = document.getElementById('shopping-list');
  listContainer.innerHTML = '';
  const storeOrder = ['Costco', 'TJ', 'Asian', '任意'];
  const checkedItems = state.checkins[`shopping-${dateToStr(monday)}`] || {};

  storeOrder.forEach(store => {
    if (!byStore[store] || byStore[store].length === 0) return;
    const card = document.createElement('div');
    card.className = 'card';
    const title = document.createElement('div');
    title.style.fontWeight = '500';
    title.style.marginBottom = '8px';
    title.innerHTML = `<i class="ti ti-building-store" aria-hidden="true" style="margin-right:6px;"></i>${STORE_NAMES[store]}`;
    card.appendChild(title);

    byStore[store].sort((a,b) => a.category.localeCompare(b.category)).forEach(ing => {
      const itemKey = `${store}-${ing.id}`;
      const checked = !!checkedItems[itemKey];
      const item = document.createElement('div');
      item.className = 'checklist-item' + (checked ? ' checked' : '');
      item.innerHTML = `
        <input type="checkbox" id="shop-${itemKey}" ${checked ? 'checked' : ''} onchange="toggleShoppingItem('${dateToStr(monday)}','${itemKey}')" />
        <label for="shop-${itemKey}" style="flex:1; font-size:14px;">${ing.name}</label>
        <span class="tag" style="background:var(--gray-bg); color:var(--text-secondary);">${ing.category}</span>
      `;
      card.appendChild(item);
    });
    listContainer.appendChild(card);
  });

  if (Object.keys(byStore).length === 0) {
    listContainer.innerHTML = `<div class="empty-state"><i class="ti ti-shopping-cart-off" aria-hidden="true"></i>本週計劃尚未生成</div>`;
  }
}

function toggleShoppingItem(weekStart, itemKey) {
  const key = `shopping-${weekStart}`;
  if (!state.checkins[key]) state.checkins[key] = {};
  state.checkins[key][itemKey] = !state.checkins[key][itemKey];
  saveState();
  const monday = getDisplayWeekMonday();
  renderShoppingList(getPlanForWeek(monday), monday);
}

// ============================================================
// CYCLE page
// ============================================================
let cycleSelectStart = null; // holds the first-tapped date during range selection

function renderCycle() {
  const container = document.getElementById('cycle-calendar');
  container.innerHTML = '';

  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startWeekday = firstDay.getDay(); // 0=Sun

  const card = document.createElement('div');
  card.className = 'card';

  const header = document.createElement('div');
  header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; font-weight:500;';
  header.textContent = `${year}年${month+1}月`;
  card.appendChild(header);

  if (cycleSelectStart) {
    const hint = document.createElement('div');
    hint.className = 'banner';
    hint.textContent = `已選 ${cycleSelectStart}，再點一個日期以標記整段範圍，或再點一次取消`;
    card.appendChild(hint);
  }

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid; grid-template-columns:repeat(7,1fr); gap:4px; text-align:center; font-size:12px;';

  ['日','一','二','三','四','五','六'].forEach(d => {
    const cell = document.createElement('div');
    cell.style.color = 'var(--text-secondary)';
    cell.style.padding = '4px 0';
    cell.textContent = d;
    grid.appendChild(cell);
  });

  for (let i = 0; i < startWeekday; i++) {
    grid.appendChild(document.createElement('div'));
  }

  for (let day = 1; day <= lastDay.getDate(); day++) {
    const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const status = state.cycleLog[dateStr];
    const cell = document.createElement('div');
    cell.style.cssText = 'padding:6px 0; border-radius:50%; cursor:pointer; aspect-ratio:1; display:flex; align-items:center; justify-content:center;';
    if (status === 'period') {
      cell.style.background = 'var(--coral-bg)';
      cell.style.color = 'var(--coral-dark)';
    }
    if (dateStr === cycleSelectStart) {
      cell.style.border = '1.5px solid var(--coral)';
    }
    if (dateStr === todayStr()) {
      cell.style.outline = '1.5px solid var(--primary)';
      cell.style.outlineOffset = '1px';
    }
    cell.textContent = day;
    cell.onclick = () => handleCycleDayClick(dateStr);
    grid.appendChild(cell);
  }

  card.appendChild(grid);
  container.appendChild(card);

  renderCycleSummary();
}

// tap-to-select-range: first tap sets start, second tap fills the range,
// tapping the same single date again toggles it off.
function handleCycleDayClick(dateStr) {
  if (!cycleSelectStart) {
    if (state.cycleLog[dateStr] === 'period') {
      // tapping an already-marked single day removes it
      delete state.cycleLog[dateStr];
      saveState();
      renderCycle();
      return;
    }
    cycleSelectStart = dateStr;
    renderCycle();
    return;
  }

  if (cycleSelectStart === dateStr) {
    // tapped same date again: mark just this single day, cancel range mode
    state.cycleLog[dateStr] = 'period';
    cycleSelectStart = null;
    saveState();
    renderCycle();
    return;
  }

  // fill range between cycleSelectStart and dateStr (inclusive)
  let start = new Date(cycleSelectStart);
  let end = new Date(dateStr);
  if (start > end) [start, end] = [end, start];

  const d = new Date(start);
  while (d <= end) {
    state.cycleLog[dateToStr(d)] = 'period';
    d.setDate(d.getDate() + 1);
  }

  cycleSelectStart = null;
  saveState();
  renderCycle();
}

// group consecutive 'period' dates into cycles, return array of {start, end, length}
function getPeriodRanges() {
  const dates = Object.entries(state.cycleLog)
    .filter(([k, v]) => v === 'period')
    .map(([k]) => k)
    .sort();

  const ranges = [];
  let rangeStart = null, prev = null;

  dates.forEach(dateStr => {
    if (!rangeStart) {
      rangeStart = dateStr;
    } else {
      const prevDate = new Date(prev);
      const curDate = new Date(dateStr);
      const dayDiff = Math.round((curDate - prevDate) / 86400000);
      if (dayDiff > 1) {
        // gap: close previous range
        ranges.push(closeRange(rangeStart, prev));
        rangeStart = dateStr;
      }
    }
    prev = dateStr;
  });
  if (rangeStart) ranges.push(closeRange(rangeStart, prev));
  return ranges;
}
function closeRange(start, end) {
  const len = Math.round((new Date(end) - new Date(start)) / 86400000) + 1;
  return { start, end, length: len };
}

function renderCycleSummary() {
  const summary = document.getElementById('cycle-summary');
  const ranges = getPeriodRanges();

  if (ranges.length === 0) {
    summary.innerHTML = `<p class="stats" style="margin:0;">點選日期標記月經來潮的日子，連續範圍會自動歸為一次經期</p>`;
    return;
  }

  const last = ranges[ranges.length - 1];
  let html = `
    <p style="margin:0 0 4px;"><i class="ti ti-droplet" aria-hidden="true" style="margin-right:6px; color:var(--coral);"></i>最近一次：${last.start} ~ ${last.end}（${last.length}天）</p>
  `;

  if (ranges.length >= 2) {
    // cycle lengths = gap between consecutive period start dates
    const cycleLengths = [];
    for (let i = 1; i < ranges.length; i++) {
      const gap = Math.round((new Date(ranges[i].start) - new Date(ranges[i-1].start)) / 86400000);
      cycleLengths.push(gap);
    }
    const avgCycle = Math.round(cycleLengths.reduce((a,b)=>a+b,0) / cycleLengths.length);
    const avgLength = Math.round(ranges.reduce((a,r)=>a+r.length,0) / ranges.length);

    html += `<p class="stats" style="margin:4px 0;">平均週期長度：${avgCycle} 天 · 平均經期長度：${avgLength} 天</p>`;

    // predict next period & compare to "on time"
    const predictedNext = new Date(last.start);
    predictedNext.setDate(predictedNext.getDate() + avgCycle);
    const predictedStr = dateToStr(predictedNext);
    const today = new Date();
    const diffDays = Math.round((today - predictedNext) / 86400000);

    html += `<div class="divider"></div>`;
    html += `<p style="margin:0 0 4px;"><i class="ti ti-calendar-event" aria-hidden="true" style="margin-right:6px;"></i>預測下次來潮：${predictedStr}</p>`;

    if (diffDays > 3) {
      html += `<p class="banner warning" style="margin:0;">已超過預測日期 ${diffDays} 天，可能延遲</p>`;
    } else if (diffDays >= 0) {
      html += `<p class="banner warning" style="margin:0;">已到預測日期附近（${diffDays}天前），留意是否來潮</p>`;
    } else if (diffDays < -3) {
      html += `<p class="stats" style="margin:0;">還有約 ${-diffDays} 天</p>`;
    } else {
      html += `<p class="stats" style="margin:0;">即將到來（${-diffDays}天內）</p>`;
    }

    // regularity note based on variance of cycle lengths
    if (cycleLengths.length >= 2) {
      const maxDiff = Math.max(...cycleLengths) - Math.min(...cycleLengths);
      html += `<p class="stats" style="margin:8px 0 0;">${maxDiff <= 4 ? '近期週期較規律' : '近期週期波動較大（差異達' + maxDiff + '天）'}</p>`;
    }
  } else {
    html += `<p class="stats" style="margin:4px 0;">記錄到第2次經期後，可顯示週期規律性分析</p>`;
  }

  summary.innerHTML = html;
}


// ============================================================
// HEALTH page
// ============================================================
const HEALTH_REFERENCE = {
  a1c: { label: 'A1c', unit: '%', normal: [4.8,5.6], high: 6.4 },
  vitd: { label: 'Vitamin D', unit: 'ng/mL', normal: [30,100], low: 20 },
  trig: { label: 'Triglycerides', unit: 'mg/dL', normal: [0,149] },
  ldl: { label: 'LDL', unit: 'mg/dL', normal: [0,99] },
};

function flagFor(metric, value) {
  const ref = HEALTH_REFERENCE[metric];
  if (value < ref.normal[0]) return 'low';
  if (value > ref.normal[1]) return 'high';
  return 'ok';
}

function renderHealth() {
  // ensure baseline record from the PDF exists
  if (state.healthRecords.length === 0) {
    state.healthRecords.push({ date: '2026-05-30', a1c: 6.1, vitd: 5.3, trig: 280, ldl: 126 });
    saveState();
  }
  if (!state.weightRecords) state.weightRecords = [];

  const sorted = [...state.healthRecords].sort((a,b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];

  const cardsContainer = document.getElementById('health-metric-cards');
  cardsContainer.innerHTML = '';
  Object.entries(HEALTH_REFERENCE).forEach(([key, ref]) => {
    const value = latest[key];
    if (value === null || value === undefined) return;
    const flag = flagFor(key, value);
    const card = document.createElement('div');
    card.className = 'metric-card';
    card.innerHTML = `
      <p class="metric-label">${ref.label}</p>
      <p class="metric-value">${value} ${ref.unit}${flag !== 'ok' ? `<span class="metric-flag flag-${flag}">${flag === 'high' ? '偏高' : '偏低'}</span>` : ''}</p>
    `;
    cardsContainer.appendChild(card);
  });

  // weight
  renderWeightSection();

  // history
  const historyContainer = document.getElementById('health-history');
  historyContainer.innerHTML = '';
  [...sorted].reverse().forEach(rec => {
    const row = document.createElement('div');
    row.className = 'card';
    row.style.marginBottom = '8px';
    row.innerHTML = `
      <p style="font-weight:500; margin:0 0 4px;">${rec.date}</p>
      <p style="font-size:13px; margin:0; color:var(--text-secondary);">
        A1c ${rec.a1c ?? '-'}% · Vit D ${rec.vitd ?? '-'} ng/mL · Trig ${rec.trig ?? '-'} mg/dL · LDL ${rec.ldl ?? '-'} mg/dL
      </p>
    `;
    historyContainer.appendChild(row);
  });
}

function renderWeightSection() {
  const latestEl = document.getElementById('weight-latest');
  const sorted = [...state.weightRecords].sort((a,b) => a.date.localeCompare(b.date));

  if (sorted.length === 0) {
    latestEl.innerHTML = `<p class="stats" style="margin:0;">尚無體重記錄</p>`;
  } else {
    const latest = sorted[sorted.length - 1];
    let trendHtml = '';
    if (sorted.length >= 2) {
      const prev = sorted[sorted.length - 2];
      const diff = Math.round((latest.weight - prev.weight) * 10) / 10;
      const arrow = diff > 0 ? 'ti-arrow-up' : diff < 0 ? 'ti-arrow-down' : 'ti-minus';
      trendHtml = ` <span class="stats"><i class="ti ${arrow}" aria-hidden="true"></i> ${diff > 0 ? '+' : ''}${diff} kg</span>`;
    }
    latestEl.innerHTML = `<p class="metric-value" style="margin:0;">${latest.weight} kg${trendHtml}</p><p class="stats" style="margin:0;">${latest.date}</p>`;
  }

  // set default date input to today
  const dateInput = document.getElementById('weight-date');
  if (!dateInput.value) dateInput.value = todayStr();

  // history (last 5)
  const historyEl = document.getElementById('weight-history');
  historyEl.innerHTML = '';
  [...sorted].reverse().slice(0, 5).forEach(rec => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex; justify-content:space-between; font-size:13px; padding:4px 0; color:var(--text-secondary);';
    row.innerHTML = `<span>${rec.date}</span><span>${rec.weight} kg</span>`;
    historyEl.appendChild(row);
  });
}

function addWeightRecord() {
  const date = document.getElementById('weight-date').value || todayStr();
  const weight = parseFloat(document.getElementById('weight-value').value);
  if (isNaN(weight)) return;

  if (!state.weightRecords) state.weightRecords = [];
  // replace existing record for same date if present
  const existingIdx = state.weightRecords.findIndex(r => r.date === date);
  if (existingIdx >= 0) {
    state.weightRecords[existingIdx].weight = weight;
  } else {
    state.weightRecords.push({ date, weight });
  }
  saveState();
  document.getElementById('weight-value').value = '';
  renderHealth();
}

function addHealthRecord() {
  const date = document.getElementById('health-date').value || todayStr();
  const a1c = parseFloat(document.getElementById('health-a1c').value);
  const vitd = parseFloat(document.getElementById('health-vitd').value);
  const trig = parseFloat(document.getElementById('health-trig').value);
  const ldl = parseFloat(document.getElementById('health-ldl').value);

  if (isNaN(a1c) && isNaN(vitd) && isNaN(trig) && isNaN(ldl)) return;

  state.healthRecords.push({
    date,
    a1c: isNaN(a1c) ? null : a1c,
    vitd: isNaN(vitd) ? null : vitd,
    trig: isNaN(trig) ? null : trig,
    ldl: isNaN(ldl) ? null : ldl,
  });
  saveState();

  ['health-a1c','health-vitd','health-trig','health-ldl','health-date'].forEach(id => {
    document.getElementById(id).value = '';
  });
  renderHealth();
}

// ============================================================
// SETTINGS page
// ============================================================
function renderSettings() {
  // cheat day picker
  const picker = document.getElementById('cheat-day-picker');
  picker.innerHTML = '';
  const orderedDays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  orderedDays.forEach(dayKey => {
    const pill = document.createElement('div');
    pill.className = 'day-pill' + (state.settings.cheatDay === dayKey ? ' selected' : '');
    pill.textContent = DAY_LABELS[dayKey].replace('週','');
    pill.onclick = () => setCheatDay(dayKey);
    picker.appendChild(pill);
  });

  // schedule settings
  document.getElementById('set-sport-time').value = state.settings.sportTime || '16:00';
  document.getElementById('set-iron-min').value = state.settings.ironMinPerWeek || 3;

  renderMedicationList();
  renderIngredientList();
  renderRecipeList();
  renderRecipeIngredientPicker();

  // notification status
  updateNotifStatus();
}

function renderRecipeList() {
  document.getElementById('recipe-count').textContent = state.recipes.length;
  const recipeList = document.getElementById('recipe-list');
  recipeList.innerHTML = '';
  state.recipes.forEach(r => {
    const item = document.createElement('div');
    item.className = 'recipe-item';
    const inUse = recipeInUseInAnyPlan(r.id);
    item.innerHTML = `
      <div style="flex:1;">
        <span class="recipe-name">${r.name}</span>
        <div>${r.tags.map(t=>`<span class="tag tag-${t}">${t}</span>`).join('')}</div>
      </div>
      <button onclick="deleteRecipe('${r.id}')" aria-label="刪除" style="font-size:12px; padding:4px 8px; flex-shrink:0;" ${inUse ? 'disabled title="此菜色在已生成的週計劃中使用，無法刪除"' : ''}>
        <i class="ti ti-trash" aria-hidden="true"></i>
      </button>
    `;
    recipeList.appendChild(item);
  });
}

function recipeInUseInAnyPlan(recipeId) {
  return Object.values(state.weeklyPlans || {}).some(plan =>
    Object.values(plan.days).some(d => d.first === recipeId || d.second === recipeId)
  );
}

function deleteRecipe(id) {
  if (recipeInUseInAnyPlan(id)) {
    alert('此菜色在已生成的週計劃中使用，無法刪除。可先「整週重新生成」後再刪除。');
    return;
  }
  state.recipes = state.recipes.filter(r => r.id !== id);
  saveState();
  renderRecipeList();
}

// ============================================================
// New recipe form
// ============================================================
function renderRecipeIngredientPicker() {
  const container = document.getElementById('new-recipe-ingredients');
  container.innerHTML = '';

  const byCategory = {};
  state.ingredients.forEach(ing => {
    if (!byCategory[ing.category]) byCategory[ing.category] = [];
    byCategory[ing.category].push(ing);
  });

  Object.entries(byCategory).forEach(([cat, items]) => {
    const catLabel = document.createElement('p');
    catLabel.className = 'stats';
    catLabel.style.margin = '4px 0 2px';
    catLabel.textContent = cat;
    container.appendChild(catLabel);

    items.forEach(ing => {
      const row = document.createElement('label');
      row.style.cssText = 'display:flex; align-items:center; gap:8px; padding:4px 0; font-size:13px; cursor:pointer;';
      row.innerHTML = `
        <input type="checkbox" value="${ing.id}" class="recipe-ingredient-checkbox" style="width:16px; height:16px;" />
        ${ing.name}
      `;
      container.appendChild(row);
    });
  });
}

function addRecipe() {
  const name = document.getElementById('new-recipe-name').value.trim();
  if (!name) { alert('請輸入菜色名稱'); return; }

  const mealType = document.getElementById('new-recipe-mealtype').value;
  const tagSelect = document.getElementById('new-recipe-tags');
  const tags = Array.from(tagSelect.selectedOptions || []).map(o => o.value);
  const note = document.getElementById('new-recipe-note').value.trim();

  const ingredientIds = Array.from(document.querySelectorAll('.recipe-ingredient-checkbox'))
    .filter(cb => cb.checked)
    .map(cb => cb.value);

  if (ingredientIds.length === 0) {
    alert('請至少選擇一項食材');
    return;
  }

  state.recipes.push({
    id: `r-${Date.now()}`,
    name, mealType, tags, ingredientIds,
    note: note || undefined,
  });
  saveState();

  document.getElementById('new-recipe-name').value = '';
  document.getElementById('new-recipe-note').value = '';
  Array.from(tagSelect.options).forEach(o => o.selected = false);
  document.querySelectorAll('.recipe-ingredient-checkbox').forEach(cb => cb.checked = false);

  renderRecipeList();
  alert('已新增菜色，將在下次「整週重新生成」或「換一個」時可能被選中');
}

function setCheatDay(dayKey) {
  state.settings.cheatDay = dayKey;
  saveState();
  ensureWeeklyPlan(); // note: won't regenerate existing week unless manually triggered
  renderSettings();
}

function saveScheduleSettings() {
  state.settings.sportTime = document.getElementById('set-sport-time').value;
  saveState();
  renderToday();
  alert('已儲存');
}

function saveRuleSettings() {
  state.settings.ironMinPerWeek = parseInt(document.getElementById('set-iron-min').value, 10) || 3;
  saveState();
  // regenerate the currently displayed week's plan immediately so the change is visible
  const monday = getDisplayWeekMonday();
  const mondayStr = dateToStr(monday);
  state.weeklyPlans[mondayStr] = generateWeeklyPlan(monday);
  saveState();
  renderToday();
  alert('已儲存，菜單已依新規則重新生成');
}

// ============================================================
// Medications list editor
// ============================================================
function renderMedicationList() {
  const container = document.getElementById('medication-list');
  container.innerHTML = '';
  if (!state.medications || state.medications.length === 0) {
    container.innerHTML = `<p class="stats" style="margin:0;">尚無用藥記錄</p>`;
    return;
  }
  state.medications.forEach(m => {
    const row = document.createElement('div');
    row.className = 'recipe-item';
    row.innerHTML = `
      <div style="flex:1;">
        <span class="recipe-name" style="${m.active ? '' : 'color:var(--text-secondary); text-decoration:line-through;'}">${m.name}</span>
        <span class="stats" style="margin:0;">${m.time}${m.withMeal ? ' · 隨餐' : ''}</span>
      </div>
      <div class="btn-row" style="flex-shrink:0;">
        <button onclick="toggleMedicationActive('${m.id}')" aria-label="${m.active ? '停用' : '啟用'}" style="font-size:12px; padding:4px 8px;">
          ${m.active ? '停用' : '啟用'}
        </button>
        <button onclick="deleteMedication('${m.id}')" aria-label="刪除" style="font-size:12px; padding:4px 8px;">
          <i class="ti ti-trash" aria-hidden="true"></i>
        </button>
      </div>
    `;
    container.appendChild(row);
  });
}

function addMedication() {
  const name = document.getElementById('new-med-name').value.trim();
  if (!name) return;
  const time = document.getElementById('new-med-time').value || '13:00';
  const withMeal = document.getElementById('new-med-withmeal').checked;

  if (!state.medications) state.medications = [];
  state.medications.push({
    id: `m-${Date.now()}`,
    name, time, withMeal, active: true,
  });
  saveState();
  document.getElementById('new-med-name').value = '';
  renderMedicationList();
  renderToday();
}

function toggleMedicationActive(id) {
  const med = state.medications.find(m => m.id === id);
  if (med) med.active = !med.active;
  saveState();
  renderMedicationList();
  renderToday();
}

function deleteMedication(id) {
  state.medications = state.medications.filter(m => m.id !== id);
  saveState();
  renderMedicationList();
  renderToday();
}

// ============================================================
// Ingredients list editor
// ============================================================
function renderIngredientList() {
  document.getElementById('ingredient-count').textContent = state.ingredients.length;
  const container = document.getElementById('ingredient-list');
  container.innerHTML = '';

  // group by category for readability
  const byCategory = {};
  state.ingredients.forEach(ing => {
    if (!byCategory[ing.category]) byCategory[ing.category] = [];
    byCategory[ing.category].push(ing);
  });

  Object.entries(byCategory).forEach(([cat, items]) => {
    const catLabel = document.createElement('p');
    catLabel.className = 'stats';
    catLabel.style.margin = '8px 0 2px';
    catLabel.textContent = cat;
    container.appendChild(catLabel);

    items.forEach(ing => {
      const inUse = state.recipes.some(r => r.ingredientIds.includes(ing.id));
      const row = document.createElement('div');
      row.className = 'recipe-item';
      row.innerHTML = `
        <span class="recipe-name">${ing.name} <span class="stats" style="margin:0;">· ${STORE_NAMES[ing.store] || ing.store}</span></span>
        <button onclick="deleteIngredient('${ing.id}')" aria-label="刪除" style="font-size:12px; padding:4px 8px;" ${inUse ? 'disabled title="此食材已被菜色使用，無法刪除"' : ''}>
          <i class="ti ti-trash" aria-hidden="true"></i>
        </button>
      `;
      container.appendChild(row);
    });
  });
}

function addIngredient() {
  const name = document.getElementById('new-ing-name').value.trim();
  if (!name) return;
  const category = document.getElementById('new-ing-category').value;
  const store = document.getElementById('new-ing-store').value;

  state.ingredients.push({
    id: `i-${Date.now()}`,
    name, category, store,
  });
  saveState();
  document.getElementById('new-ing-name').value = '';
  renderIngredientList();
}

function deleteIngredient(id) {
  const inUse = state.recipes.some(r => r.ingredientIds.includes(id));
  if (inUse) {
    alert('此食材已被菜色使用，無法刪除。請先從菜色中移除。');
    return;
  }
  state.ingredients = state.ingredients.filter(i => i.id !== id);
  saveState();
  renderIngredientList();
}

// ============================================================
// PWA / Notifications
// ============================================================
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {
      // service worker registration may fail in some sandboxed contexts; non-fatal
    });
  }
}

function updateNotifStatus() {
  const statusEl = document.getElementById('notif-status');
  if (!('Notification' in window)) {
    statusEl.textContent = '此瀏覽器不支援通知';
    return;
  }
  const perm = Notification.permission;
  if (perm === 'granted') {
    statusEl.textContent = '通知已啟用';
  } else if (perm === 'denied') {
    statusEl.textContent = '通知權限已被拒絕，請至系統設定開啟';
  } else {
    statusEl.textContent = '尚未啟用通知';
  }
}

function requestNotificationPermission() {
  if (!('Notification' in window)) {
    alert('此瀏覽器不支援通知功能');
    return;
  }
  Notification.requestPermission().then(perm => {
    updateNotifStatus();
    if (perm === 'granted') {
      new Notification('PCOS健康節律', { body: '通知已啟用，提醒功能將正常運作' });
    }
  });
}

// ============================================================
// Weather / sun exposure card
// ============================================================
const WEATHER_OPTIONS = [
  {key:'sunny', label:'晴天', icon:'ti-sun'},
  {key:'cloudy', label:'多雲', icon:'ti-cloud'},
  {key:'rainy', label:'雨天', icon:'ti-cloud-rain'},
];

function renderWeatherCard() {
  const dateStr = todayStr();
  const container = document.getElementById('weather-card-container');
  const weather = state.weatherLog[dateStr];
  const checkins = getCheckins(dateStr);
  const wentOutside = !!checkins['sun-exposure'];

  if (!weather) {
    // ask user to pick today's weather
    container.innerHTML = `
      <div class="card">
        <p style="margin:0 0 8px; font-size:13px; color:var(--text-secondary);">今天天氣如何？</p>
        <div class="btn-row">
          ${WEATHER_OPTIONS.map(w => `
            <button onclick="setWeather('${w.key}')" style="flex:1;">
              <i class="ti ${w.icon}" aria-hidden="true"></i> ${w.label}
            </button>
          `).join('')}
        </div>
      </div>
    `;
    return;
  }

  if (weather === 'sunny' && !wentOutside) {
    container.innerHTML = `
      <div class="banner">
        <i class="ti ti-sun" aria-hidden="true"></i> 今天天氣不錯，你的Vitamin D數值偏低，午餐後曬10分鐘太陽有助吸收。
        <div style="margin-top:8px;">
          <button onclick="markSunExposure()" style="font-size:12px; padding:4px 10px;">
            <i class="ti ti-check" aria-hidden="true"></i> 今天已曬太陽
          </button>
        </div>
      </div>
    `;
  } else if (weather === 'sunny' && wentOutside) {
    container.innerHTML = `<div class="banner"><i class="ti ti-sun" aria-hidden="true"></i> 今天已完成日曬，做得很好。</div>`;
  } else {
    container.innerHTML = '';
  }
}

function setWeather(key) {
  state.weatherLog[todayStr()] = key;
  saveState();
  renderWeatherCard();
}

function markSunExposure() {
  const dateStr = todayStr();
  if (!state.checkins[dateStr]) state.checkins[dateStr] = {};
  state.checkins[dateStr]['sun-exposure'] = true;
  saveState();
  renderWeatherCard();
}
