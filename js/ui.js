/* =====================================================================
   ui.js - Tampilan dan interaksi event untuk semua halaman SAP PM Dashboard.
   Perhitungan angka berada di Calc (calc.js) & DemoData (data.js).
   
   Struktur File:
   1. Konstanta, State & Helper Umum
   2. Komponen Tabel, Pagination & Chart
   3. Modul 01: Reliability & Cost
   4. Modul 02: Maintenance Calendar
   5. Modul 03: Inventory Monitoring
   6. Sistem Tab, Routing & Filter Lipat
   7. Sinkronisasi Google Sheets
   8. Inisialisasi Aplikasi (init)
   ===================================================================== */
(function () {
  'use strict';

  var DemoData = window.DemoData;
  var Calc = window.Calc;

  /* ===================================================================
     1. KONSTANTA, STATE & HELPER UMUM
     =================================================================== */
  var PLANT_NAMES = {
    '6410': 'Cikarang',
    '6420': 'Karawang'
  };

  var COLORS = {
    brand: '#1f4e79',
    accent: '#e07a1f',
    neutral: '#9e9e9e'
  };

  var ORDER_STATUS_COLORS = {
    Completed: '#2e7d32',
    Prepared: '#1f6fb2',
    Overdue: '#c62828'
  };

  var INVENTORY_STATUS_COLORS = {
    'Out of Stock': '#c62828',
    'Below Minimum': '#c96a0a',
    'Normal': '#2e7d32',
    'Above Maximum': '#4a5560'
  };

  var INVENTORY_CATEGORY_COLORS = {
    'Fast Moving': '#1f7a7a',
    'Slow Moving': '#3d6f99'
  };

  var MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  var FISCAL_MONTHS = ['04', '05', '06', '07', '08', '09', '10', '11', '12', '01', '02', '03'];

  var ROUTES = {
    rc: 'reliability-cost',
    mc: 'maintenance-calendar',
    iv: 'inventory',
    rp: 'request-pr',
    sm: 'summary'
  };

  var ALL_TABS = ['rc', 'mc', 'iv', 'rp', 'sm'];
  var PAGE_SIZE = 10;
  var CALENDAR_MAX_LANES = 3;
  var MS_PER_DAY = 86400000;

  var ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var TILE_ICONS = {
    calendar: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/></svg>',
    check: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/></svg>',
    warning: '<svg viewBox="0 0 24 24"><path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.2v.01"/></svg>',
    ring: function (progress) {
      var arc = progress == null
        ? ''
        : '<circle cx="18" cy="18" r="14" stroke-dasharray="' + (Math.max(0, Math.min(1, progress)) * 87.96).toFixed(2) + ' 87.96"/>';
      return '<svg viewBox="0 0 36 36" style="transform:rotate(-90deg)"><circle class="trk" cx="18" cy="18" r="14"/>' + arc + '</svg>';
    }
  };

  /* State Aplikasi */
  var state = {
    charts: {},
    tableSorts: {},
    tablePages: {},
    inventoryFilterSig: '',
    calendarFilterSig: '',
    calendar: {
      ym: Calc.orderMonths()[0],
      selectedDate: null
    },
    activeTab: 'rc',
    openedTabs: ['rc'],
    scrollPositions: {},
    sheetsBusy: false,
    lastGoodSync: ''
  };

  /* --- DOM & Formatting Helpers --- */
  function $(id) {
    return document.getElementById(id);
  }

  function formatNumber(num, decimals) {
    if (num == null) return 'Unavailable';
    var digits = decimals || 0;
    return num.toLocaleString('id-ID', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function formatDate(isoStr) {
    if (!isoStr) return '-';
    return isoStr.slice(8, 10) + '/' + isoStr.slice(5, 7) + '/' + isoStr.slice(0, 4);
  }

  function formatShortDate(isoStr) {
    return isoStr.slice(8, 10) + '/' + isoStr.slice(5, 7);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getTodayIso() {
    var now = new Date();
    var year = now.getFullYear();
    var month = ('0' + (now.getMonth() + 1)).slice(-2);
    var day = ('0' + now.getDate()).slice(-2);
    return year + '-' + month + '-' + day;
  }

  function formatTimeHHMM(date) {
    return ('0' + date.getHours()).slice(-2) + ':' + ('0' + date.getMinutes()).slice(-2);
  }

  function getUniqueSorted(items) {
    return items
      .filter(function (val, idx, arr) { return arr.indexOf(val) === idx; })
      .sort();
  }

  function closestByAttr(element, attrName, boundary) {
    var el = element;
    while (el && el !== boundary) {
      if (el.getAttribute && el.getAttribute(attrName) != null) return el;
      el = el.parentNode;
    }
    return null;
  }

  function renderPill(label) {
    var bg = ORDER_STATUS_COLORS[label] ||
             INVENTORY_STATUS_COLORS[label] ||
             INVENTORY_CATEGORY_COLORS[label] ||
             COLORS.neutral;
    return '<span class="pill" style="background:' + bg + '">' + label + '</span>';
  }

  function populateSelect(selectEl, items, allLabel) {
    var prefix = allLabel ? '<option value="">' + allLabel + '</option>' : '';
    var optionsHtml = items.map(function (item) {
      return '<option value="' + item[0] + '">' + item[1] + '</option>';
    }).join('');
    selectEl.innerHTML = prefix + optionsHtml;
  }

  function populateSelectPreserve(selectEl, items, allLabel) {
    var prevValue = selectEl.value;
    populateSelect(selectEl, items, allLabel);
    var stillExists = Array.prototype.some.call(selectEl.options, function (opt) {
      return opt.value === prevValue;
    });
    if (prevValue && stillExists) {
      selectEl.value = prevValue;
    }
  }

  function renderKpiCard(label, value, delta, note) {
    return (
      '<div class="kpi">' +
        '<div class="kl">' + label + '</div>' +
        '<div class="kv">' + value + '</div>' +
        '<div class="kd ' + (delta ? delta.cls : '') + '">' + (delta ? delta.text : '') + '</div>' +
        '<div class="kn">' + (note || '') + '</div>' +
      '</div>'
    );
  }

  function calculateDelta(current, previous, lowerIsBetter, isPercentagePoint) {
    if (current == null || previous == null || (!isPercentagePoint && previous === 0)) {
      return { text: 'vs previous: n/a', cls: '' };
    }
    var diff = isPercentagePoint ? (current - previous) : ((current - previous) / previous) * 100;
    var sign = diff > 0 ? '+' : '';
    var unit = isPercentagePoint ? ' pp' : '%';
    var cls = diff === 0 ? '' : ((diff < 0) === !!lowerIsBetter ? 'good' : 'bad');

    return {
      text: sign + formatNumber(diff, 1) + unit + ' vs previous',
      cls: cls
    };
  }

  /* Exposed globally: dipakai juga oleh calphoto.js */
  window.OrderStatus = function (order) {
    if (order.status === 'Complete') return 'Completed';
    var targetDate = order.finish || order.plannedStart;
    return targetDate < getTodayIso() ? 'Overdue' : 'Prepared';
  };


  /* ===================================================================
     2. KOMPONEN TABEL, PAGINATION & CHART
     =================================================================== */
  function renderChart(canvasId, config) {
    if (typeof Chart === 'undefined') {
      $('app-warn').hidden = false;
      return;
    }

    Chart.defaults.global.defaultFontFamily = '"Segoe UI", Arial, sans-serif';
    Chart.defaults.global.defaultFontColor = '#222';
    Chart.defaults.global.defaultFontSize = 13;
    Chart.defaults.scale.gridLines.color = 'rgba(0,0,0,.12)';

    if (state.charts[canvasId]) {
      state.charts[canvasId].destroy();
    }

    config.options = config.options || {};
    config.options.maintainAspectRatio = false;
    state.charts[canvasId] = new Chart($(canvasId).getContext('2d'), config);
  }

  function buildPageNumbers(currentPage, totalPages) {
    var pages = [];
    var lastAdded = 0;

    for (var i = 0; i < totalPages; i++) {
      var isEdge = (i === 0 || i === totalPages - 1);
      var isNearCurrent = Math.abs(i - currentPage) <= 1;
      var isNearStart = (currentPage <= 2 && i <= 3);
      var isNearEnd = (currentPage >= totalPages - 3 && i >= totalPages - 4);

      if (isEdge || isNearCurrent || isNearStart || isNearEnd) {
        if (i - lastAdded > 1) pages.push('...');
        pages.push(i);
        lastAdded = i;
      }
    }
    return pages;
  }

  /* HTML pager memakai atribut data-pg="nomor halaman", dipakai juga oleh summary.js */
  function buildPagerHtml(currentPage, totalPages, totalItems, pageSize) {
    var from = totalItems ? currentPage * pageSize + 1 : 0;
    var to = Math.min(totalItems, (currentPage + 1) * pageSize);

    var pageButtons = buildPageNumbers(currentPage, totalPages).map(function (page) {
      if (page === '...') return '<span class="dots">...</span>';
      var activeAttr = page === currentPage ? ' class="on" aria-current="page"' : '';
      return '<button type="button" data-pg="' + page + '"' + activeAttr + '>' + (page + 1) + '</button>';
    }).join('');

    return (
      '<div class="pager">' +
        '<span class="pg-info">Menampilkan ' + formatNumber(from) + '-' + formatNumber(to) + ' dari ' + formatNumber(totalItems) + ' data</span>' +
        '<div class="pg-btns">' +
          '<button type="button" data-pg="' + (currentPage - 1) + '"' + (currentPage === 0 ? ' disabled' : '') + ' aria-label="Halaman sebelumnya">&lsaquo;</button>' +
          pageButtons +
          '<button type="button" data-pg="' + (currentPage + 1) + '"' + (currentPage >= totalPages - 1 ? ' disabled' : '') + ' aria-label="Halaman berikutnya">&rsaquo;</button>' +
        '</div>' +
      '</div>'
    );
  }

  window.Pager = {
    size: PAGE_SIZE,
    html: buildPagerHtml
  };

  function renderTable(containerId, columns, rows, onRerender, emptyMessage) {
    var container = $(containerId);
    var activeSort = state.tableSorts[containerId];
    var totalRows = rows.length;
    var totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));

    var sortedRows = !activeSort ? rows : rows.slice().sort(function (a, b) {
      var valA = a[activeSort.key];
      var valB = b[activeSort.key];
      if (valA == null) return 1;
      if (valB == null) return -1;
      var cmp = valA < valB ? -1 : (valA > valB ? 1 : 0);
      return cmp * activeSort.dir;
    });

    var currentPage = Math.min(state.tablePages[containerId] || 0, totalPages - 1);
    state.tablePages[containerId] = currentPage;
    var pagedRows = sortedRows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

    container.onclick = function (e) {
      var target = e.target;
      var pageAttr = target.getAttribute && target.getAttribute('data-pg');
      if (pageAttr != null) {
        state.tablePages[containerId] = +pageAttr;
        return onRerender();
      }

      var sortKey = target.getAttribute && target.getAttribute('data-k');
      if (!sortKey) return;

      var prevSort = state.tableSorts[containerId];
      state.tableSorts[containerId] = {
        key: sortKey,
        dir: (prevSort && prevSort.key === sortKey) ? -prevSort.dir : 1
      };
      state.tablePages[containerId] = 0;
      onRerender();
    };

    var theadHtml = columns.map(function (col) {
      var isSorted = activeSort && activeSort.key === col.k;
      var sortArrow = isSorted ? (activeSort.dir > 0 ? ' &#9650;' : ' &#9660;') : '';
      return '<th data-k="' + col.k + '"' + (col.n ? ' class="num"' : '') + '>' + col.l + sortArrow + '</th>';
    }).join('');

    var tbodyHtml = pagedRows.length
      ? pagedRows.map(function (row) {
          var cells = columns.map(function (col) {
            var val = col.f ? col.f(row) : (row[col.k] == null ? '-' : row[col.k]);
            return '<td' + (col.n ? ' class="num"' : '') + '>' + val + '</td>';
          }).join('');
          return '<tr>' + cells + '</tr>';
        }).join('')
      : '<tr><td colspan="' + columns.length + '" class="empty">' + emptyMessage + '</td></tr>';

    container.innerHTML =
      '<table class="dt">' +
        '<thead><tr>' + theadHtml + '</tr></thead>' +
        '<tbody>' + tbodyHtml + '</tbody>' +
      '</table>' +
      (totalRows > PAGE_SIZE ? buildPagerHtml(currentPage, totalPages, totalRows, PAGE_SIZE) : '');
  }


  /* ===================================================================
     3. MODUL 01: RELIABILITY & COST
     =================================================================== */
  var RELIABILITY_COLUMNS = [
    { k: 'id', l: 'Section' },
    { k: 'group', l: 'Group' },
    { k: 'site', l: 'Site' },
    { k: 'loadH', l: 'Loading time (h)', n: 1, f: function (r) { return formatNumber(r.loadH, 0); } },
    { k: 'troubleH', l: 'Breakdown time (h)', n: 1, f: function (r) { return formatNumber(r.troubleH, 0); } },
    { k: 'freq', l: 'Frequency', n: 1, f: function (r) { return formatNumber(r.freq); } },
    { k: 'ir', l: 'IR (%)', n: 1, f: function (r) { return formatNumber(r.ir, 2); } },
    { k: 'mttr', l: 'MTTR (h)', n: 1, f: function (r) { return formatNumber(r.mttr, 2); } },
    { k: 'mtbf', l: 'MTBF (h)', n: 1, f: function (r) { return formatNumber(r.mtbf, 1); } }
  ];

  function getReliabilityFilters() {
    return {
      from: $('rc-from').value,
      to: $('rc-to').value,
      site: $('rc-site').value,
      section: $('rc-sec').value
    };
  }

  function renderReliabilityKpis(current, previous) {
    $('rc-kpis').innerHTML =
      renderKpiCard(
        'Incident Rate (IR)',
        current.ir == null ? 'Unavailable' : formatNumber(current.ir, 2) + '%',
        calculateDelta(current.ir, previous && previous.ir, true, true),
        'breakdown ' + formatNumber(current.troubleH, 0) + ' h of loading ' + formatNumber(current.loadH, 0) + ' h'
      ) +
      renderKpiCard(
        'MTTR',
        current.mttr == null ? 'Unavailable' : formatNumber(current.mttr, 2) + ' h',
        calculateDelta(current.mttr, previous && previous.mttr, true, false),
        'breakdown time / breakdown frequency'
      ) +
      renderKpiCard(
        'MTBF',
        current.mtbf == null ? 'Unavailable' : formatNumber(current.mtbf, 1) + ' h',
        calculateDelta(current.mtbf, previous && previous.mtbf, false, false),
        'loading time / breakdown frequency'
      ) +
      renderKpiCard(
        'Breakdown frequency',
        formatNumber(current.freq),
        calculateDelta(current.freq, previous && previous.freq, true, false),
        'machine-stop troubles in the period'
      ) +
      renderKpiCard(
        'Total Maintenance Cost',
        'Unavailable',
        null,
        'no cost field in Call System 2026'
      );
  }

  function renderReliabilityCharts(filters, sectionsData) {
    var series = Calc.series(filters);
    var metric = $('rc-metric').value;
    var metricLabel = $('rc-metric').options[$('rc-metric').selectedIndex].text;

    renderChart('rc-c1', {
      type: metric === 'ir' ? 'bar' : 'line',
      data: {
        labels: series.labels,
        datasets: [{
          label: metricLabel,
          data: series[metric],
          backgroundColor: COLORS.brand,
          borderColor: COLORS.brand,
          fill: false
        }]
      },
      options: {
        legend: { display: false },
        scales: { yAxes: [{ ticks: { beginAtZero: true } }] }
      }
    });

    renderChart('rc-c2', {
      type: 'bar',
      data: {
        labels: sectionsData.map(function (s) { return s.id; }),
        datasets: [{
          label: 'IR (%)',
          data: sectionsData.map(function (s) { return s.ir == null ? null : Math.round(s.ir * 100) / 100; }),
          backgroundColor: COLORS.accent
        }]
      },
      options: {
        legend: { display: false },
        scales: { yAxes: [{ ticks: { beginAtZero: true } }] }
      }
    });
  }

  function renderReliabilityPage() {
    var filters = getReliabilityFilters();
    var kpiContainer = $('rc-kpis');

    if (filters.from > filters.to) {
      kpiContainer.innerHTML = '<div class="empty">The start month is after the end month. Change the period.</div>';
      return;
    }

    var current = Calc.reliability(filters);
    var prevPeriod = Calc.prev(filters);
    var previous = prevPeriod && Calc.reliability({
      from: prevPeriod.from,
      to: prevPeriod.to,
      site: filters.site,
      section: filters.section
    });

    $('rc-note').textContent = 'Period ' + filters.from + ' to ' + filters.to +
      (prevPeriod ? ', compared with ' + prevPeriod.from + ' to ' + prevPeriod.to : ', no previous period in the data');

    renderReliabilityKpis(current, previous);

    var sectionsData = Calc.bySection(filters);
    renderReliabilityCharts(filters, sectionsData);
    renderTable('rc-table', RELIABILITY_COLUMNS, sectionsData, renderReliabilityPage, 'No data for the selected filters.');
  }

  function updateReliabilitySectionOptions() {
    var selectedSite = $('rc-site').value;
    var filteredSections = DemoData.rel.sections
      .filter(function (s) { return !selectedSite || s.site === selectedSite; })
      .map(function (s) {
        var label = s.group === s.id ? s.id : s.id + ' (' + s.group + ')';
        return [s.id, label];
      });
    populateSelect($('rc-sec'), filteredSections, 'All sections');
  }

  function refreshReliabilityFilters() {
    var prevFrom = $('rc-from').value;
    var prevTo = $('rc-to').value;
    var monthOptions = DemoData.rel.months.map(function (m) { return [m, m]; });
    var hasMonth = function (val) {
      return monthOptions.some(function (opt) { return opt[0] === val; });
    };

    populateSelect($('rc-from'), monthOptions);
    populateSelect($('rc-to'), monthOptions);
    $('rc-from').value = hasMonth(prevFrom) ? prevFrom : monthOptions[0][0];
    $('rc-to').value = hasMonth(prevTo) ? prevTo : monthOptions[monthOptions.length - 1][0];
    updateReliabilitySectionOptions();
  }


  /* ===================================================================
     4. MODUL 02: MAINTENANCE CALENDAR
     =================================================================== */
  var ORDER_COLUMNS = [
    { k: 'plant', l: 'Plant', f: function (r) { return PLANT_NAMES[r.plant] || r.plant; } },
    { k: 'order', l: 'Order' },
    { k: 'equipmentNo', l: 'No. Mesin', f: function (r) { return String(r.equipmentNo).slice(-5); } },
    { k: 'description', l: 'Description', f: function (r) { return r.description ? escapeHtml(r.description) : '-'; } },
    { k: 'range', l: 'Range', f: function (r) { return r.range ? escapeHtml(r.range) : '-'; } },
    { k: 'plannedStart', l: 'Start', f: function (r) { return formatDate(r.plannedStart); } },
    { k: 'finish', l: 'Finish', f: function (r) { return formatDate(r.finish); } },
    { k: 'status', l: 'Status', f: function (r) { return renderPill(window.OrderStatus(r)); } },
    {
      k: 'remark',
      l: 'Remark',
      f: function (r) {
        var remark = (window.OrderExtra && window.OrderExtra.get(r.order).remark) || r.remark || '';
        return remark ? escapeHtml(remark.slice(0, 40)) : '-';
      }
    },
    {
      k: 'detail',
      l: 'Detail',
      f: function (r) {
        return '<button type="button" class="rp-b blue" data-detail="' + escapeHtml(r.order) + '">Detail / Remark</button>';
      }
    }
  ];

  function getFilteredOrders() {
    var plant = $('mc-plant').value;
    var status = $('mc-status').value;
    var query = $('mc-search').value.toLowerCase();
    var section = $('mc-line').value;

    return DemoData.orders.filter(function (order) {
      var machineNo = String(order.equipmentNo).slice(-5);
      var orderSection = order.section || (Dummy.mc[machineNo] || [])[4];
      var searchableText = (order.order + ' ' + order.equipmentNo + ' ' + (order.description || '')).toLowerCase();

      return (!plant || order.plant === plant) &&
             (!section || orderSection === section) &&
             (!status || window.OrderStatus(order) === status) &&
             (!query || searchableText.indexOf(query) >= 0);
    });
  }

  function renderCalendarTile(cls, icon, label, value, unit) {
    return (
      '<div class="tile ' + cls + '">' +
        '<div class="ti">' + icon + '</div>' +
        '<div class="tb">' +
          '<div class="tl">' + label + '</div>' +
          '<div class="tv' + (value == null ? ' na' : '') + '">' + (value == null ? 'Unavailable' : value) + '</div>' +
          '<div class="tu">' + unit + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  /* Fiscal year = April s/d Maret, dinamai tahun akhirnya (2026FY = Apr 2025 - Mar 2026) */
  function getFiscalYear(ym) {
    var year = +ym.slice(0, 4);
    var month = +ym.slice(5);
    return month >= 4 ? year + 1 : year;
  }

  function updateFiscalYearOptions() {
    var years = getUniqueSorted(
      Calc.orderMonths().map(getFiscalYear).concat(getFiscalYear(state.calendar.ym))
    );
    populateSelect($('mc-year'), years.map(function (y) { return [String(y), y + 'FY']; }));
  }

  function syncCalendarSelectors() {
    var fy = String(getFiscalYear(state.calendar.ym));
    var hasFy = Array.prototype.some.call($('mc-year').options, function (opt) { return opt.value === fy; });
    if (!hasFy) updateFiscalYearOptions();

    $('mc-year').value = fy;
    $('mc-month').value = state.calendar.ym.slice(5);
  }

  function getOrderEndDate(order) {
    return (order.finish && order.finish >= order.plannedStart) ? order.finish : order.plannedStart;
  }

  function orderCoversDate(order, isoDate) {
    return order.plannedStart <= isoDate && getOrderEndDate(order) >= isoDate;
  }

  function utcMsToIso(utcMs) {
    return new Date(utcMs).toISOString().slice(0, 10);
  }

  function buildCalendarWeekHtml(weekDates, orders, todayIso, currentMonthYm) {
    var segments = [];
    var laneEnds = [];
    var overflowCounts = [0, 0, 0, 0, 0, 0, 0];

    orders.forEach(function (order) {
      var start = order.plannedStart;
      var end = getOrderEndDate(order);
      if (end < weekDates[0] || start > weekDates[6]) return;

      segments.push({
        order: order,
        startIdx: start <= weekDates[0] ? 0 : weekDates.indexOf(start),
        endIdx: end >= weekDates[6] ? 6 : weekDates.indexOf(end),
        startsInWeek: start >= weekDates[0],
        endsInWeek: end <= weekDates[6],
        durationMs: Date.parse(end) - Date.parse(start)
      });
    });

    segments.sort(function (a, b) {
      return a.startIdx - b.startIdx || b.durationMs - a.durationMs;
    });

    segments.forEach(function (seg) {
      var lane = 0;
      while (laneEnds[lane] != null && laneEnds[lane] >= seg.startIdx) {
        lane++;
      }
      laneEnds[lane] = seg.endIdx;
      seg.lane = lane;

      if (lane >= CALENDAR_MAX_LANES) {
        for (var dayIdx = seg.startIdx; dayIdx <= seg.endIdx; dayIdx++) {
          overflowCounts[dayIdx]++;
        }
      }
    });

    var dayCellsHtml = weekDates.map(function (dateStr, idx) {
      var classes = 'gc-day' +
        (dateStr.slice(0, 7) !== currentMonthYm ? ' out' : '') +
        (dateStr === todayIso ? ' today' : '') +
        (dateStr === state.calendar.selectedDate ? ' sel' : '');

      return (
        '<div class="' + classes + '" data-d="' + dateStr + '" style="grid-column:' + (idx + 1) + '">' +
          '<span class="gc-n">' + (+dateStr.slice(8)) + '</span>' +
        '</div>'
      );
    }).join('');

    var eventBarsHtml = segments.map(function (seg) {
      if (seg.lane >= CALENDAR_MAX_LANES) return '';

      var order = seg.order;
      var status = window.OrderStatus(order);
      var machineNo = String(order.equipmentNo).slice(-5);
      var machineName = order.machineName || (Dummy.mc[machineNo] || [])[0] || '';
      var endDate = getOrderEndDate(order);

      var barClasses = 'gc-ev st-' + status +
        (seg.startsInWeek ? '' : ' cont-l') +
        (seg.endsInWeek ? '' : ' cont-r');

      var tooltip = escapeHtml(
        machineNo + ' ' + machineName +
        ' | Mulai ' + formatDate(order.plannedStart) +
        ' | Selesai ' + formatDate(endDate) +
        ' | ' + status
      );

      var prefix = seg.startsInWeek ? ('&#9654; ' + formatShortDate(order.plannedStart) + ' ') : '&#9664; ';
      var suffix = seg.endsInWeek ? (' &#9873; ' + formatShortDate(endDate)) : ' &#9654;';

      return (
        '<div class="' + barClasses + '" data-order="' + escapeHtml(order.order) + '" ' +
          'style="grid-column:' + (seg.startIdx + 1) + '/' + (seg.endIdx + 2) + ';grid-row:' + (seg.lane + 2) + '" ' +
          'title="' + tooltip + '">' +
          prefix + machineNo + ' ' + escapeHtml(machineName) + suffix +
        '</div>'
      );
    }).join('');

    var moreChipsHtml = overflowCounts.map(function (count, idx) {
      if (!count) return '';
      return '<div class="gc-more" data-d="' + weekDates[idx] + '" style="grid-column:' + (idx + 1) + ';grid-row:5">+' + count + ' lagi</div>';
    }).join('');

    return '<div class="gc-week">' + dayCellsHtml + eventBarsHtml + moreChipsHtml + '</div>';
  }

  function renderSelectedDateDetail() {
    var selectedDate = state.calendar.selectedDate;
    var activeOrders = selectedDate ? Dummy.covering(selectedDate) : [];

    $('mc-dtitle').textContent = selectedDate ? 'Activities on ' + formatDate(selectedDate) : 'Select a date';

    if (!selectedDate) {
      $('mc-detail').innerHTML = '<div class="empty">Click a date to see its maintenance orders.</div>';
      return;
    }

    if (!activeOrders.length) {
      $('mc-detail').innerHTML = '<div class="empty">No maintenance activity on this date.</div>';
      return;
    }

    var headerHtml = ORDER_COLUMNS.map(function (c) { return '<th>' + c.l + '</th>'; }).join('');
    var bodyHtml = activeOrders.map(function (row) {
      var cells = ORDER_COLUMNS.map(function (c) {
        return '<td>' + (c.f ? c.f(row) : row[c.k]) + '</td>';
      }).join('');
      return '<tr>' + cells + '</tr>';
    }).join('');

    $('mc-detail').innerHTML = '<table class="dt"><tr>' + headerHtml + '</tr>' + bodyHtml + '</table>';
  }

  function renderCalendarKpis(monthSummary) {
    var completedCount = 0;
    var overdueCount = 0;

    monthSummary.orders.forEach(function (order) {
      var status = window.OrderStatus(order);
      if (status === 'Completed') completedCount++;
      else if (status === 'Overdue') overdueCount++;
    });

    var attainment = monthSummary.total ? (completedCount / monthSummary.total) : null;

    $('mc-kpis').innerHTML =
      renderCalendarTile('blue', TILE_ICONS.calendar, 'Planned Maintenance', formatNumber(monthSummary.total), 'jobs') +
      renderCalendarTile('green', TILE_ICONS.check, 'Completed (Actual)', formatNumber(completedCount), 'jobs') +
      renderCalendarTile('red', TILE_ICONS.warning, 'Overdue / Not Completed', formatNumber(overdueCount), 'jobs') +
      renderCalendarTile(
        'amber',
        TILE_ICONS.ring(attainment),
        'Plan Attainment',
        attainment == null ? null : formatNumber(attainment * 100, 1) + '%',
        attainment == null ? 'no orders in this month' : formatNumber(completedCount) + ' of ' + formatNumber(monthSummary.total) + ' planned'
      );
  }

  function renderCalendarPage() {
    var filteredOrders = getFilteredOrders();
    var ym = state.calendar.ym;
    var year = +ym.slice(0, 4);
    var monthIdx = +ym.slice(5) - 1;
    var todayIso = getTodayIso();

    var filterSig = [ym, $('mc-plant').value, $('mc-line').value, $('mc-status').value, $('mc-search').value].join('|');
    if (filterSig !== state.calendarFilterSig) {
      state.calendarFilterSig = filterSig;
      state.tablePages['mc-table'] = 0;
    }

    /* Exposed on Dummy: dipakai oleh calphoto.js */
    Dummy.covering = function (isoDate) {
      return filteredOrders.filter(function (order) { return orderCoversDate(order, isoDate); });
    };

    $('mc-title').textContent = MONTH_NAMES[monthIdx] + ' ' + year;
    syncCalendarSelectors();

    var firstDayUtc = Date.UTC(year, monthIdx, 1);
    var lastDayUtc = Date.UTC(year, monthIdx + 1, 0);
    var mondayOffset = (new Date(firstDayUtc).getUTCDay() + 6) % 7;
    var gridStartUtc = firstDayUtc - mondayOffset * MS_PER_DAY;

    var calendarHtml = '<div class="gc-head">' +
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (day) { return '<div>' + day + '</div>'; }).join('') +
    '</div>';

    for (var weekStart = gridStartUtc; weekStart <= lastDayUtc; weekStart += 7 * MS_PER_DAY) {
      var weekDates = [];
      for (var d = 0; d < 7; d++) {
        weekDates.push(utcMsToIso(weekStart + d * MS_PER_DAY));
      }
      calendarHtml += buildCalendarWeekHtml(weekDates, filteredOrders, todayIso, ym);
    }
    $('mc-grid').innerHTML = calendarHtml;

    renderSelectedDateDetail();

    var monthSummary = Calc.monthOrders(ym, filteredOrders);
    renderCalendarKpis(monthSummary);

    $('mc-ttitle').textContent = 'Maintenance orders starting in ' + MONTH_NAMES[monthIdx] + ' ' + year;
    renderTable('mc-table', ORDER_COLUMNS, monthSummary.orders, renderCalendarPage, 'No maintenance orders start in this month.');

    var allMonths = Calc.orderMonths();
    renderChart('mc-c1', {
      type: 'bar',
      data: {
        labels: allMonths,
        datasets: [{
          label: 'Orders',
          backgroundColor: COLORS.brand,
          data: allMonths.map(function (m) { return Calc.monthOrders(m, filteredOrders).total; })
        }]
      },
      options: {
        legend: { display: false },
        scales: { yAxes: [{ ticks: { beginAtZero: true } }] }
      }
    });
  }

  /* Exposed globally: dipanggil calphoto.js setelah pop-up ditutup */
  window.McApp = { render: renderCalendarPage };


  /* ===================================================================
     5. MODUL 03: INVENTORY MONITORING
     =================================================================== */
  var INVENTORY_COLUMNS = [
    { k: 'plant', l: 'Plant', f: function (r) { return PLANT_NAMES[r.plant] || r.plant; } },
    { k: 'material', l: 'Material' },
    { k: 'description', l: 'Description' },
    { k: 'min', l: 'Minimum Stock', n: 1, f: function (r) { return formatNumber(r.min); } },
    { k: 'max', l: 'Maximum Stock', n: 1, f: function (r) { return formatNumber(r.max); } },
    { k: 'actual', l: 'Actual Stock', n: 1, f: function (r) { return formatNumber(r.actual); } },
    {
      k: 'gap',
      l: 'Gap',
      n: 1,
      f: function (r) {
        if (r.gap == null) return 'Unavailable';
        return (r.gap > 0 ? '+' : '') + formatNumber(r.gap);
      }
    },
    { k: 'status', l: 'Status', f: function (r) { return renderPill(r.status); } },
    { k: 'category', l: 'Category', f: function (r) { return renderPill(r.category); } }
  ];

  function renderInventoryKpiCard(modifierClass, label, count, totalValue) {
    return (
      '<div class="kpi k-' + modifierClass + '">' +
        '<div class="kl">' + label + '</div>' +
        '<div class="kv">' + formatNumber(count) + '</div>' +
        '<div class="kn">' + Dummy.rp(totalValue || 0) + '</div>' +
      '</div>'
    );
  }

  function renderInventoryPage() {
    var plant = $('iv-plant').value;
    var status = $('iv-status').value;
    var group = $('iv-grp').value;
    var section = $('iv-line').value;
    var machine = $('iv-mc').value;
    var query = $('iv-search').value.toLowerCase();

    var rows = DemoData.materials.map(Calc.inv).filter(function (row) {
      var searchable = (row.material + ' ' + row.description).toLowerCase();
      return (!plant || row.plant === plant) &&
             (!status || row.status === status) &&
             (!group || row.group === group) &&
             (!section || row.section === section) &&
             (!machine || row.machine === machine) &&
             (!query || searchable.indexOf(query) >= 0);
    });

    var counts = {};
    var values = { all: 0 };
    rows.forEach(function (row) {
      var itemVal = row.value || 0;
      counts[row.status] = (counts[row.status] || 0) + 1;
      counts[row.category] = (counts[row.category] || 0) + 1;
      values.all += itemVal;
      values[row.status] = (values[row.status] || 0) + itemVal;
      values[row.category] = (values[row.category] || 0) + itemVal;
    });

    var filterSig = [plant, status, group, section, machine, query].join('|');
    if (filterSig !== state.inventoryFilterSig) {
      state.inventoryFilterSig = filterSig;
      state.tablePages['iv-table'] = 0;
    }

    $('iv-count').textContent = formatNumber(rows.length) + ' data found.';
    $('iv-kpis').innerHTML =
      renderInventoryKpiCard('total', 'Total material master', rows.length, values.all) +
      renderInventoryKpiCard('out', 'Out of stock', counts['Out of Stock'] || 0, values['Out of Stock']) +
      renderInventoryKpiCard('below', 'Below minimum', counts['Below Minimum'] || 0, values['Below Minimum']) +
      renderInventoryKpiCard('normal', 'Normal', counts.Normal || 0, values.Normal) +
      renderInventoryKpiCard('above', 'Above maximum', counts['Above Maximum'] || 0, values['Above Maximum']) +
      renderInventoryKpiCard('slow', 'Slow moving', counts['Slow Moving'] || 0, values['Slow Moving']) +
      renderInventoryKpiCard('fast', 'Fast moving', counts['Fast Moving'] || 0, values['Fast Moving']);

    renderTable('iv-table', INVENTORY_COLUMNS, rows, renderInventoryPage, 'No materials match the selected filters.');
  }


  /* ===================================================================
     6. SISTEM TAB, ROUTING & FILTER LIPAT
     =================================================================== */
  var PAGE_RENDERERS = {
    rc: renderReliabilityPage,
    mc: renderCalendarPage,
    iv: renderInventoryPage,
    rp: function () { if (window.RequestPR) window.RequestPR.render(); },
    sm: function () { if (window.Summary) window.Summary.render(); }
  };

  function getMenuMeta(tabId) {
    var btn = document.querySelector('nav button[data-tab="' + tabId + '"]');
    return {
      no: btn.getAttribute('data-no'),
      name: btn.getAttribute('data-name'),
      icon: btn.innerHTML
    };
  }

  function getTabContentEl(tabId) {
    return $('tab-' + tabId).querySelector('.content');
  }

  function getTabFromHash() {
    var slug = location.hash.replace(/^#\/?/, '');
    for (var key in ROUTES) {
      if (ROUTES[key] === slug) return key;
    }
    return 'rc';
  }

  function renderTopTabs() {
    $('app-tabs').innerHTML = state.openedTabs.map(function (tabId, idx) {
      var meta = getMenuMeta(tabId);
      var closeBtn = state.openedTabs.length > 1
        ? '<button type="button" class="tab-x" data-close="' + tabId + '" title="Close" aria-label="Close ' + escapeHtml(meta.name) + '">' + ICON_CLOSE + '</button>'
        : '';

      if (idx === 0) {
        return '<div class="tab on"><h1 id="app-title"><span class="no">' + escapeHtml(meta.no) + '</span> ' + escapeHtml(meta.name) + '</h1>' + closeBtn + '</div>';
      }
      return '<div class="tab"><button type="button" class="tab-open" data-open="' + tabId + '" title="Open ' + escapeHtml(meta.name) + '">' + meta.icon + '<span>' + escapeHtml(meta.no) + ' ' + escapeHtml(meta.name) + '</span></button>' + closeBtn + '</div>';
    }).join('');
  }

  function switchTab(tabId) {
    var meta = getMenuMeta(tabId);
    var targetHash = '#/' + ROUTES[tabId];

    if (!$('tab-' + state.activeTab).hidden) {
      state.scrollPositions[state.activeTab] = getTabContentEl(state.activeTab).scrollTop;
    }

    state.activeTab = tabId;

    var existingIdx = state.openedTabs.indexOf(tabId);
    if (existingIdx >= 0) state.openedTabs.splice(existingIdx, 1);
    state.openedTabs.unshift(tabId);

    if (location.hash !== targetHash) location.hash = targetHash;
    document.title = meta.name + ' | SAP PM Dashboard';

    ALL_TABS.forEach(function (id) {
      $('tab-' + id).hidden = (id !== tabId);
    });

    Array.prototype.forEach.call(document.querySelectorAll('nav button'), function (btn) {
      btn.className = btn.getAttribute('data-tab') === tabId ? 'on' : '';
    });

    $('app-crumb').innerHTML = 'Transaction &#9656; ' + escapeHtml(meta.no) + ' ' + escapeHtml(meta.name);
    renderTopTabs();
    PAGE_RENDERERS[tabId]();
    getTabContentEl(tabId).scrollTop = state.scrollPositions[tabId] || 0;
  }

  function closeTab(tabId) {
    if (state.openedTabs.length < 2) return;
    state.openedTabs.splice(state.openedTabs.indexOf(tabId), 1);

    if (tabId === state.activeTab) {
      switchTab(state.openedTabs[0]);
    } else {
      renderTopTabs();
    }
  }

  function initFilterFoldButtons() {
    Array.prototype.forEach.call(document.querySelectorAll('.pane .filters'), function (asideEl) {
      var paneEl = asideEl.parentNode;
      var storageKey = 'pm.fold.' + paneEl.id;
      var btn = document.createElement('button');

      btn.type = 'button';
      btn.className = 'fold-btn';
      btn.title = 'Sembunyikan / tampilkan filter';
      btn.setAttribute('aria-label', btn.title);
      btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
      asideEl.insertBefore(btn, asideEl.firstChild);

      try {
        if (localStorage.getItem(storageKey)) paneEl.classList.add('fold');
      } catch (e) {}

      btn.onclick = function () {
        var isFolded = paneEl.classList.toggle('fold');
        try {
          localStorage.setItem(storageKey, isFolded ? '1' : '');
        } catch (e) {}
        setTimeout(function () {
          window.dispatchEvent(new Event('resize'));
        }, 220);
      };
    });
  }

  function refreshDynamicDataFilters() {
    var materialPlants = getUniqueSorted(DemoData.materials.map(function (m) { return m.plant; }))
      .map(function (p) { return [p, PLANT_NAMES[p] || p]; });
    populateSelectPreserve($('iv-plant'), materialPlants, 'All plants');

    var orderPlants = getUniqueSorted(DemoData.orders.map(function (o) { return o.plant; }))
      .map(function (p) { return [p, PLANT_NAMES[p] || p]; });
    populateSelectPreserve($('mc-plant'), orderPlants, 'All plants');

    updateFiscalYearOptions();
  }


  /* ===================================================================
     7. SINKRONISASI GOOGLE SHEETS
     =================================================================== */
  function setSourceStatus(text, isError) {
    var statusEl = $('app-src');
    statusEl.textContent = text;
    statusEl.title = text;
    statusEl.className = 'src' + (isError ? ' bad' : '');
  }

  function getMachineOptions() {
    return Object.keys(Dummy.mc).sort().map(function (key) {
      return [key, key + ' ' + Dummy.mc[key][0]];
    });
  }

  function syncGoogleSheets() {
    var SheetData = window.SheetData;
    if (!SheetData || state.sheetsBusy) return;

    state.sheetsBusy = true;
    SheetData.load(function (err, res) {
      state.sheetsBusy = false;

      if (err) {
        var prefix = state.lastGoodSync
          ? 'last good read ' + state.lastGoodSync + ', refresh failed: '
          : 'copy from js/data.js, Google Sheets problem: ';
        setSourceStatus('Calendar and Inventory: ' + prefix + err.message, true);
        return;
      }

      state.lastGoodSync = formatTimeHHMM(res.at);

      if (res.changed) {
        DemoData.orders = res.orders;
        DemoData.materials = res.materials;

        if (Calc.orderMonths().indexOf(state.calendar.ym) < 0) {
          state.calendar.ym = Calc.orderMonths()[0];
          state.calendar.selectedDate = null;
        }

        refreshDynamicDataFilters();
        if (state.activeTab !== 'rc') {
          PAGE_RENDERERS[state.activeTab]();
        }
      }

      var ignoredTotal = res.skipped.orders + res.skipped.materials;
      var statusMsg =
        'Calendar and Inventory: Google Sheets, ' +
        formatNumber(res.orders.length) + ' orders and ' +
        formatNumber(res.materials.length) + ' materials, read at ' + state.lastGoodSync +
        (ignoredTotal ? ', ' + formatNumber(ignoredTotal) + ' invalid rows ignored (' + res.skipped.orders + ' orders, ' + res.skipped.materials + ' materials)' : '') +
        (res.byTitle.orders && res.byTitle.materials ? '' : ', columns read by position');

      setSourceStatus(statusMsg, ignoredTotal > 0);

      if (SheetData.loadExtra) {
        SheetData.loadExtra(function (extraErr, extraChanged) {
          var statusEl = $('app-src');
          var suffix = extraErr
            ? ' | Reliability and Summary tabs: copy from js/data.js and js/dummy.js (' + extraErr.message + ')'
            : ' | Reliability and Summary tabs: Google Sheets';

          statusEl.textContent += suffix;
          statusEl.title = statusEl.textContent;
          if (extraErr) statusEl.className = 'src bad';

          if (extraChanged) {
            refreshReliabilityFilters();
            populateSelectPreserve($('iv-mc'), getMachineOptions(), 'All machines');
            refreshDynamicDataFilters();
            if (window.Summary) window.Summary.reset();
            PAGE_RENDERERS[state.activeTab]();
          }
        });
      }
    });
  }


  /* ===================================================================
     8. INISIALISASI APLIKASI (INIT)
     =================================================================== */
  function bindReliabilityEvents() {
    var months = DemoData.rel.months.map(function (m) { return [m, m]; });
    var sites = getUniqueSorted(DemoData.rel.sections.map(function (s) { return s.site; }));

    populateSelect($('rc-from'), months);
    populateSelect($('rc-to'), months);
    $('rc-from').value = '2026-02';
    $('rc-to').value = DemoData.rel.months[DemoData.rel.months.length - 1];

    populateSelect($('rc-site'), sites.map(function (s) { return [s, s]; }), 'All sites');
    updateReliabilitySectionOptions();

    ['rc-from', 'rc-to', 'rc-sec', 'rc-metric'].forEach(function (id) {
      $(id).onchange = renderReliabilityPage;
    });
    $('rc-site').onchange = function () {
      updateReliabilitySectionOptions();
      renderReliabilityPage();
    };
  }

  function bindInventoryEvents() {
    populateSelect($('iv-status'), Object.keys(INVENTORY_STATUS_COLORS).map(function (s) { return [s, s]; }), 'All statuses');
    populateSelect($('iv-grp'), [['Main Component', 'Main Component'], ['Aksesoris', 'Aksesoris']], 'All categories');
    populateSelect($('iv-line'), Dummy.sections.map(function (s) { return [s, s]; }), 'All sections');
    populateSelect($('iv-mc'), getMachineOptions(), 'All machines');

    ['iv-plant', 'iv-status', 'iv-grp', 'iv-line', 'iv-mc'].forEach(function (id) {
      $(id).onchange = renderInventoryPage;
    });
    $('iv-search').oninput = renderInventoryPage;
  }

  function bindCalendarEvents() {
    populateSelect($('mc-month'), FISCAL_MONTHS.map(function (mm) { return [mm, MONTH_NAMES[+mm - 1]]; }));
    populateSelect($('mc-line'), Dummy.sections.map(function (s) { return [s, s]; }), 'All sections');
    populateSelect($('mc-status'), [
      ['Prepared', 'Prepared (biru)'],
      ['Completed', 'Completed (hijau)'],
      ['Overdue', 'Overdue (merah)']
    ], 'All statuses');

    ['mc-plant', 'mc-line', 'mc-status'].forEach(function (id) {
      $(id).onchange = renderCalendarPage;
    });
    $('mc-search').oninput = renderCalendarPage;

    $('mc-month').onchange = $('mc-year').onchange = function () {
      var monthVal = $('mc-month').value;
      var fiscalYear = +$('mc-year').value;
      var calYear = (+monthVal >= 4) ? (fiscalYear - 1) : fiscalYear;

      state.calendar.ym = calYear + '-' + monthVal;
      state.calendar.selectedDate = null;
      renderCalendarPage();
    };

    $('mc-prev').onclick = function () {
      state.calendar.ym = Calc.mAdd(state.calendar.ym, -1);
      state.calendar.selectedDate = null;
      renderCalendarPage();
    };

    $('mc-next').onclick = function () {
      state.calendar.ym = Calc.mAdd(state.calendar.ym, 1);
      state.calendar.selectedDate = null;
      renderCalendarPage();
    };

    $('mc-grid').onclick = function (e) {
      var dayCell = closestByAttr(e.target, 'data-d', this);
      if (dayCell) {
        state.calendar.selectedDate = dayCell.getAttribute('data-d');
        renderCalendarPage();
      }
    };
  }

  function bindGlobalNavigationEvents() {
    Array.prototype.forEach.call(document.querySelectorAll('nav button'), function (btn) {
      btn.onclick = function () {
        switchTab(btn.getAttribute('data-tab'));
      };
    });

    $('app-tabs').onclick = function (e) {
      var closeTarget = closestByAttr(e.target, 'data-close', this);
      if (closeTarget) return closeTab(closeTarget.getAttribute('data-close'));

      var openTarget = closestByAttr(e.target, 'data-open', this);
      if (openTarget) return switchTab(openTarget.getAttribute('data-open'));
    };

    $('app-refresh').onclick = function () {
      syncGoogleSheets();
      PAGE_RENDERERS[state.activeTab]();
    };

    Array.prototype.forEach.call(document.querySelectorAll('[data-apply]'), function (btn) {
      btn.onclick = function () {
        PAGE_RENDERERS[state.activeTab]();
      };
    });

    window.addEventListener('hashchange', function () {
      var tabId = getTabFromHash();
      if (tabId !== state.activeTab) switchTab(tabId);
    });
  }

  function init() {
    bindReliabilityEvents();
    bindInventoryEvents();
    bindCalendarEvents();
    refreshDynamicDataFilters();

    bindGlobalNavigationEvents();
    initFilterFoldButtons();

    switchTab(getTabFromHash());

    var SheetData = window.SheetData;
    setSourceStatus('Calendar and Inventory: ' + (SheetData ? 'copy from js/data.js, reading Google Sheets...' : 'copy from js/data.js (js/sheets.js not loaded)'));
    syncGoogleSheets();

    if (SheetData && SheetData.config.refreshMinutes > 0) {
      setInterval(function () {
        if (!document.hidden) syncGoogleSheets();
      }, SheetData.config.refreshMinutes * 60000);
    }
  }

  init();
})();