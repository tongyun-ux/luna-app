// ===== 食材庫 =====
const DEFAULT_INGREDIENTS = [
  // 蛋白質
  {id:'i01', name:'鮭魚', category:'蛋白質', store:'Costco'},
  {id:'i02', name:'鱸魚片', category:'蛋白質', store:'Asian'},
  {id:'i03', name:'雞腿肉(去皮)', category:'蛋白質', store:'Costco'},
  {id:'i04', name:'雞胸肉', category:'蛋白質', store:'Costco'},
  {id:'i05', name:'豬里肌瘦肉片', category:'蛋白質', store:'Asian'},
  {id:'i06', name:'豆腐', category:'蛋白質', store:'Asian'},
  {id:'i07', name:'蝦', category:'蛋白質', store:'Costco'},
  {id:'i08', name:'雞蛋', category:'蛋白質', store:'Costco'},
  {id:'i09', name:'牛腱肉', category:'蛋白質', store:'Asian'},
  {id:'i10', name:'白肉魚片', category:'蛋白質', store:'Asian'},
  {id:'i11', name:'鯖魚', category:'蛋白質', store:'TJ'},
  {id:'i12', name:'蛤蜊', category:'蛋白質', store:'Asian'},
  {id:'i13', name:'希臘優格', category:'蛋白質', store:'Costco'},
  {id:'i14', name:'無糖豆漿', category:'蛋白質', store:'Asian'},
  // 蔬菜
  {id:'i20', name:'花椰菜', category:'蔬菜', store:'Costco'},
  {id:'i21', name:'香菇', category:'蔬菜', store:'Asian'},
  {id:'i22', name:'小白菜', category:'蔬菜', store:'Asian'},
  {id:'i23', name:'空心菜', category:'蔬菜', store:'Asian'},
  {id:'i24', name:'高麗菜', category:'蔬菜', store:'Costco'},
  {id:'i25', name:'青椒(雙色)', category:'蔬菜', store:'TJ'},
  {id:'i26', name:'洋蔥', category:'蔬菜', store:'Costco'},
  {id:'i27', name:'木耳', category:'蔬菜', store:'Asian'},
  {id:'i28', name:'青江菜', category:'蔬菜', store:'Asian'},
  {id:'i29', name:'秋葵', category:'蔬菜', store:'Asian'},
  {id:'i30', name:'絲瓜', category:'蔬菜', store:'Asian'},
  {id:'i31', name:'番茄(大)', category:'蔬菜', store:'TJ'},
  {id:'i32', name:'南瓜', category:'蔬菜', store:'TJ'},
  {id:'i33', name:'白蘿蔔', category:'蔬菜', store:'Asian'},
  {id:'i34', name:'海帶', category:'蔬菜', store:'Asian'},
  {id:'i35', name:'A菜', category:'蔬菜', store:'Asian'},
  {id:'i36', name:'油菜', category:'蔬菜', store:'Asian'},
  {id:'i37', name:'小黃瓜', category:'蔬菜', store:'Asian'},
  {id:'i38', name:'金針菇', category:'蔬菜', store:'Asian'},
  {id:'i39', name:'玉米', category:'蔬菜', store:'Costco'},
  {id:'i40', name:'綜合沙拉葉', category:'蔬菜', store:'TJ'},
  {id:'i41', name:'紅蘿蔔', category:'蔬菜', store:'Costco'},
  {id:'i42', name:'藍莓', category:'蔬菜', store:'Costco'},
  {id:'i43', name:'酪梨', category:'蔬菜', store:'TJ'},
  // 澱粉
  {id:'i50', name:'糙米', category:'澱粉', store:'Costco'},
  {id:'i51', name:'藜麥', category:'澱粉', store:'TJ'},
  {id:'i52', name:'地瓜', category:'澱粉', store:'Asian'},
  {id:'i53', name:'紫米', category:'澱粉', store:'Asian'},
  {id:'i54', name:'五穀米', category:'澱粉', store:'Costco'},
  {id:'i55', name:'全麥吐司', category:'澱粉', store:'TJ'},
  // 調味/其他
  {id:'i60', name:'蒜頭', category:'調味', store:'任意'},
  {id:'i61', name:'油醋汁', category:'調味', store:'TJ'},
  {id:'i62', name:'起司', category:'調味', store:'TJ'},
];

// ===== 菜色庫 =====
// mealType: 'first' | 'second' | 'either'
// tags: 控糖 / 補鐵 / 放縱餐 / 備餐
const DEFAULT_RECIPES = [
  {id:'r01', name:'香煎鮭魚 + 蒜炒花椰菜、乾煸香菇 + 糙米飯1/2碗', mealType:'first', tags:['控糖'], ingredientIds:['i01','i20','i21','i60','i50'], note:'進食順序：先菜→後肉→最後飯'},
  {id:'r02', name:'去皮滷雞腿肉1隻 + 水煮小白菜、炒空心菜 + 蒸地瓜1小條', mealType:'second', tags:['控糖'], ingredientIds:['i03','i22','i23','i52']},
  {id:'r03', name:'清蒸鱸魚片 + 水煮高麗菜、炒雙色青椒 + 藜麥飯1/2碗', mealType:'first', tags:['控糖'], ingredientIds:['i02','i24','i25','i51']},
  {id:'r04', name:'香煎豆腐 + 炒豬里肌瘦肉片+洋蔥炒蛋、木耳炒青江菜 + 紫米飯1/2碗', mealType:'second', tags:['補鐵'], ingredientIds:['i06','i05','i26','i08','i27','i28','i53']},
  {id:'r05', name:'鮮蝦炒蛋(2蛋+6蝦) + 涼拌秋葵、炒絲瓜 + 五穀飯1/2碗', mealType:'first', tags:['控糖'], ingredientIds:['i07','i08','i29','i30','i54']},
  {id:'r06', name:'蒜泥瘦白肉 + 高麗菜炒香菇、大番茄1顆 + 蒸南瓜1塊', mealType:'second', tags:['控糖','補鐵'], ingredientIds:['i05','i24','i21','i31','i32']},
  {id:'r07', name:'烤雞胸肉片 + 溫熱綜合沙拉(淋油醋汁) + 糙米飯1/2碗', mealType:'first', tags:['控糖'], ingredientIds:['i04','i40','i61','i50']},
  {id:'r08', name:'清燉牛腱肉片 + 滷白蘿蔔、海帶、炒A菜 + 地瓜1小條', mealType:'second', tags:['補鐵'], ingredientIds:['i09','i33','i34','i35','i52']},
  {id:'r09', name:'乾煎鯖魚 + 炒油菜、涼拌小黃瓜 + 藜麥飯1/2碗', mealType:'first', tags:['控糖'], ingredientIds:['i11','i36','i37','i51']},
  {id:'r10', name:'豆腐海鮮溫熱湯(蛤蜊、豆腐、魚片+高麗菜、金針菇) + 甜玉米1/2根', mealType:'second', tags:['補鐵'], ingredientIds:['i12','i06','i10','i24','i38','i39']},
  {id:'r11', name:'放鬆外食聚餐(昆布火鍋/日式料理/牛排館)', mealType:'first', tags:['放縱餐'], ingredientIds:[], note:'不喝含糖飲料、不吃油炸與宮保/勾芡類食物'},
  {id:'r12', name:'原味希臘優格 + 藍莓一小把 + 水煮蛋1顆', mealType:'second', tags:['控糖'], ingredientIds:['i13','i42','i08']},
  {id:'r13', name:'無糖豆漿 + 蔬菜起司蛋捲(2蛋) + 1/4顆酪梨 + 1片全麥吐司', mealType:'first', tags:['補鐵'], ingredientIds:['i14','i08','i26','i43','i55','i62']},
  {id:'r14', name:'蔬菜燉菇雞湯(高麗菜、香菇、金針菇、紅蘿蔔+雞肉)', mealType:'second', tags:['補鐵'], ingredientIds:['i24','i21','i38','i41','i04']},
];

// ===== 時段模板 =====
const SCHEDULE_TEMPLATES = {
  weekday: [
    {time:'08:00', cat:'作息', title:'起床 · 溫開水500c.c.', icon:'ti-glass-full', color:'gray'},
    {time:'09:00-12:00', cat:'美國會議', title:'線上會議', icon:'ti-video', color:'gray'},
    {time:'12:30', cat:'第一餐', title:'__MEAL_FIRST__', icon:'ti-soup', color:'teal'},
    {time:'16:00-16:30', cat:'運動', title:'__SPORT__', icon:'ti-walk', color:'blue'},
    {time:'17:30', cat:'第二餐', title:'__MEAL_SECOND__', icon:'ti-soup', color:'teal'},
    {time:'18:00+', cat:'大陸會議', title:'晚間會議', sub:'配溫開水，開啟夜間斷食', icon:'ti-video', color:'gray'},
    {time:'23:00', cat:'作息', title:'準時入睡', icon:'ti-moon', color:'gray'},
  ],
  weekend: [
    {time:'09:00', cat:'作息', title:'起床 · 飲水500c.c.', icon:'ti-glass-full', color:'gray'},
    {time:'12:30', cat:'第一餐', title:'__MEAL_FIRST__', icon:'ti-soup', color:'teal'},
    {time:'15:00', cat:'備餐時間', title:'洗切一週蔬菜分裝', icon:'ti-cut', color:'gray'},
    {time:'17:30', cat:'第二餐', title:'__MEAL_SECOND__', icon:'ti-soup', color:'teal'},
    {time:'22:30', cat:'作息', title:'放鬆就寢', icon:'ti-moon', color:'gray'},
  ],
};

// ===== 用藥清單 (預設) =====
// active: 是否仍在服用；time: 提醒時間；withMeal: 是否需隨餐服用
const DEFAULT_MEDICATIONS = [
  {id:'m01', name:'維生素D (高劑量)', time:'13:00', withMeal:true, active:true},
  {id:'m02', name:'避孕藥', time:'13:00', withMeal:true, active:true},
];

const SPORT_OPTIONS = [
  {id:'A', name:'方案A：走路機快走30分鐘', sub:'時速3.5-4.0mph，達微喘狀態'},
  {id:'B', name:'方案B：大肌肉控糖訓練', sub:'深蹲、弓步蹲，增肌提升代謝'},
];

// 預設使用者設定
const DEFAULT_SETTINGS = {
  cheatDay: 'Sat', // 放縱餐日, 預設週六
  sportTime: '16:00',
  ironMinPerWeek: 3,
};

const STORE_NAMES = {
  Costco: 'Costco',
  TJ: "Trader Joe's",
  Asian: 'Bellevue Asian Family Market',
  '任意': '任意超市',
};
