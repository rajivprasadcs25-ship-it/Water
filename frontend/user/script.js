const menuToggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#sidebar');
const mobileScrim = document.querySelector('#mobile-scrim');
const toast = document.querySelector('#toast');
const resultDialog = document.querySelector('#result-dialog');
const profileToggle = document.querySelector('#profile-toggle');
const profileDropdown = document.querySelector('#profile-dropdown');
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
const welcomeTitle = document.querySelector('#welcome-title');
let greetingName = 'Rajiv';
if (welcomeTitle && welcomeTitle.firstChild) {
  greetingName = welcomeTitle.firstChild.textContent.match(/,\s*(.*)$/)?.[1] || 'Rajiv';
}

function updateWelcomeGreeting() {
  if (!welcomeTitle || !welcomeTitle.firstChild) return;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  welcomeTitle.firstChild.textContent = `${greeting}, ${greetingName}`;
}

updateWelcomeGreeting();
window.setInterval(updateWelcomeGreeting, 60_000);

fetch('/api/auth/me').then((response) => response.ok ? response.json() : null).then((data) => {
  const fullName = data?.user?.fullName;
  if (!fullName) return;
  greetingName = fullName.trim().split(/\s+/)[0];
  updateWelcomeGreeting();
  const profileName = document.querySelector('.profile-name');
  const profileCardName = document.querySelector('#profile-card-name');
  if (profileName) profileName.textContent = fullName;
  if (profileCardName) profileCardName.textContent = fullName;
  const initials = fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  document.querySelectorAll('.account-avatar, .profile-card-avatar').forEach((avatar) => avatar.textContent = initials);
}).catch(() => {});

let dashboardAreaName = 'Greenfield Ward 06';
let dashboardQuality = null;
let dashboardSchedules = null;
let dashboardServices = null;
let dashboardRecentIssues = null;
let dashboardRecentSanitationRequests = null;
let dashboardDataLoaded = false;

function formatDashboardDate(value, options = { day: '2-digit', month: 'short' }) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat('en-IN', options).format(date);
}

function formatSupplyTime(value) {
  const [hourText, minute = '00'] = String(value || '').split(':');
  const hour = Number(hourText);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return { time: '--:--', period: '' };
  return { time: `${hour % 12 || 12}:${minute}`, period: hour >= 12 ? 'PM' : 'AM' };
}

function getUpcomingSupplies(schedules, count = 4) {
  const byWeekday = new Map(schedules.map((schedule) => [Number(schedule.weekday), schedule]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const upcoming = [];
  for (let offset = 0; offset < 22 && upcoming.length < count; offset += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() + offset);
    const schedule = byWeekday.get(date.getDay());
    if (!schedule || schedule.status === 'cancelled') continue;
    if (offset === 0) {
      const [endHour, endMinute] = schedule.endTime.split(':').map(Number);
      if (now.getHours() * 60 + now.getMinutes() >= endHour * 60 + endMinute) continue;
    }
    upcoming.push({ ...schedule, date });
  }
  return upcoming;
}

function updateUpcomingSupplies(schedules) {
  const upcoming = getUpcomingSupplies(schedules);
  if (!upcoming.length) return;
  const next = upcoming[0];
  const start = formatSupplyTime(next.startTime);
  const end = formatSupplyTime(next.endTime);
  const dayLabel = formatDashboardDate(next.date, { weekday: 'long', day: '2-digit', month: 'short' });
  const [day, month, date] = dayLabel.replace(',', '').split(' ');
  const schedulePanel = document.querySelector('.schedule-panel');
  if (!schedulePanel) return;
  schedulePanel.querySelector('.panel-top h3').textContent = dashboardAreaName;
  schedulePanel.querySelector('.time-day').innerHTML = `${day.toUpperCase()} <span>·</span> ${date} ${month.toUpperCase()}`;
  const timeHeading = schedulePanel.querySelector('.schedule-time > strong');
  if (timeHeading && timeHeading.firstChild) timeHeading.firstChild.textContent = `${start.time} `;
  const timeEm = timeHeading?.querySelector('em');
  if (timeEm) timeEm.textContent = start.period;
  const ranges = schedulePanel.querySelectorAll('.time-range span');
  if (ranges[2]) ranges[2].textContent = `${end.time} ${end.period}`;
  const durationMinutes = Number(next.endTime.slice(0, 2)) * 60 + Number(next.endTime.slice(3)) - Number(next.startTime.slice(0, 2)) * 60 - Number(next.startTime.slice(3));
  if (ranges[1]) ranges[1].textContent = `${Math.max(1, Math.round(durationMinutes / 60))} HOURS`;
  const scheduleBadge = schedulePanel.querySelector('.schedule-badge');
  if (scheduleBadge && scheduleBadge.lastChild) scheduleBadge.lastChild.textContent = ` ${next.status === 'delayed' ? 'DELAYED' : 'ON SCHEDULE'}`;
  const scheduleNote = schedulePanel.querySelector('.schedule-note span');
  if (scheduleNote) scheduleNote.textContent = next.status === 'delayed'
    ? `The next supply is delayed. Current expected time: ${start.time} ${start.period}.`
    : `Next water supply is scheduled for ${start.time} ${start.period}.`;

  const upcomingList = document.querySelector('#upcoming-list');
  if (!upcomingList) return;
  const expanded = weekToggle?.getAttribute('aria-expanded') === 'true';
  upcomingList.replaceChildren(...upcoming.map((item, index) => {
    const row = document.createElement('div');
    row.className = `upcoming-row${index > 1 ? ' extra-schedule' : ''}`;
    row.hidden = index > 1 && !expanded;
    const weekday = document.createElement('span');
    weekday.className = `day-mark${index === 0 ? ' day-today' : ''}`;
    weekday.textContent = item.date.toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase();
    const date = document.createElement('span');
    date.className = 'upcoming-date';
    const dateTitle = document.createElement('strong');
    dateTitle.textContent = formatDashboardDate(item.date, { day: '2-digit', month: 'long' });
    const dateDescription = document.createElement('small');
    dateDescription.textContent = 'Scheduled supply';
    date.append(dateTitle, dateDescription);
    const time = formatSupplyTime(item.startTime);
    const supplyTime = document.createElement('span');
    supplyTime.className = 'upcoming-time';
    supplyTime.textContent = `${time.time} ${time.period}`;
    const state = document.createElement('span');
    state.className = `row-state${index === 0 ? ' state-planned' : ''}`;
    state.textContent = index === 0 ? 'UP NEXT' : 'SCHEDULED';
    row.append(weekday, date, supplyTime, state);
    return row;
  }));
}

function updateCommunityServices(services) {
  const cards = new Map([
    ['toilet_cleaning', document.querySelector('.toilet-symbol')?.closest('.service-card')],
    ['waste_collection', document.querySelector('.waste-symbol')?.closest('.service-card')],
    ['drain_maintenance', document.querySelector('.drain-symbol')?.closest('.service-card')],
  ]);
  services.forEach((service) => {
    const card = cards.get(service.serviceCode);
    if (!card) return;
    const heading = card.querySelector('h3');
    const summary = card.querySelector(':scope > p');
    if (heading) heading.textContent = service.serviceName;
    if (summary) summary.textContent = service.description;
    const state = card.querySelector('.service-state');
    if (state) {
      const dot = state.querySelector('.status-dot');
      if (dot) {
        dot.classList.toggle('dot-amber', service.status === 'maintenance');
        dot.classList.toggle('dot-green', service.status !== 'maintenance');
      }
      if (state.lastChild) state.lastChild.textContent = service.status === 'maintenance' ? 'Maintenance' : service.status === 'scheduled' ? 'On schedule' : 'Available';
    }
    const bottom = card.querySelector('.service-card-bottom > span');
    if (bottom) {
      const label = service.serviceCode === 'waste_collection' ? 'Next pickup' : service.serviceCode === 'toilet_cleaning' ? 'Last serviced' : 'Next service';
      if (bottom.firstChild) bottom.firstChild.textContent = `${label} `;
      const strong = bottom.querySelector('strong');
      const serviceDate = service.status === 'scheduled' ? service.nextServiceAt : service.lastServicedAt;
      if (strong) strong.textContent = serviceDate ? formatDashboardDate(serviceDate, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Not scheduled';
    }
  });
}

function updateWaterQuality(quality) {
  if (!quality) return;
  dashboardQuality = quality;
  const dateLabel = formatDashboardDate(quality.testedAt, { day: '2-digit', month: 'short', year: 'numeric' });
  const dateNode = document.querySelector('.quality-check-date strong');
  if (dateNode) dateNode.textContent = dateLabel.toUpperCase();
  const qualityLabel = document.querySelector('.quality-report .small-label');
  if (qualityLabel) qualityLabel.textContent = `${dashboardAreaName.toUpperCase()} · MUNICIPAL SUPPLY`;
  const qualityHeading = document.querySelector('.quality-report h3');
  if (qualityHeading) qualityHeading.textContent = quality.result === 'safe' ? 'Water is safe to use' : quality.result === 'unsafe' ? 'Water needs immediate attention' : 'Water requires follow-up';
  const qualitySummary = document.querySelector('.quality-report > p');
  if (qualitySummary) qualitySummary.textContent = quality.notes || 'The latest community water quality report is available.';
  const chlorineMetric = document.querySelector('.quality-metrics > div:first-child > strong');
  if (chlorineMetric && chlorineMetric.firstChild) chlorineMetric.firstChild.textContent = `${Number(quality.freeChlorine).toFixed(1)} `;
  const phMetric = document.querySelector('.quality-metrics > div:nth-child(2) > strong');
  if (phMetric && phMetric.firstChild) phMetric.firstChild.textContent = `${Number(quality.phLevel).toFixed(1)} `;
  const badge = document.querySelector('.safe-badge');
  if (badge && badge.lastChild) badge.lastChild.textContent = quality.result === 'safe' ? ' WITHIN SAFE RANGE' : quality.result === 'unsafe' ? ' UNSAFE' : ' CHECK REQUIRED';
}

async function loadUserDashboard() {
  try {
    const response = await fetch('/api/user/dashboard');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load your dashboard data.');
    dashboardAreaName = data.area.name;
    dashboardSchedules = Array.isArray(data.schedules) ? data.schedules : [];
    dashboardServices = Array.isArray(data.services) ? data.services : [];
    dashboardRecentIssues = Array.isArray(data.recentIssues) ? data.recentIssues : [];
    dashboardRecentSanitationRequests = Array.isArray(data.recentSanitationRequests) ? data.recentSanitationRequests : [];
    dashboardDataLoaded = true;
    const areaButtonStrong = document.querySelector('.area-button strong');
    if (areaButtonStrong) areaButtonStrong.textContent = dashboardAreaName;
    const scheduleTitle = document.querySelector('.schedule-panel .panel-top h3');
    if (scheduleTitle) scheduleTitle.textContent = dashboardAreaName;
    updateUpcomingSupplies(dashboardSchedules);
    updateCommunityServices(dashboardServices);
    updateWaterQuality(data.quality);
    const nextCollection = Array.isArray(data.services) ? data.services.find((service) => service.serviceCode === 'waste_collection')?.nextServiceAt : null;
    const dashboardStatusSmall = document.querySelector('.status-item:last-child small');
    if (nextCollection && dashboardStatusSmall) dashboardStatusSmall.textContent = `Next collection: ${formatDashboardDate(nextCollection, { weekday: 'long' })}`;
  } catch (error) {
    showToast(error.message || 'Could not load dashboard data.');
  }
}

loadUserDashboard();
try {
  localStorage.removeItem('jalmitra-theme');
} catch {
  // Theme follows the system preference even when storage is unavailable.
}

function applySystemTheme() {
  const resolvedTheme = systemTheme && systemTheme.matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = resolvedTheme;
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) metaThemeColor.content = resolvedTheme === 'dark' ? '#111c1a' : '#064E3B';
}

if (systemTheme) systemTheme.addEventListener('change', applySystemTheme);
applySystemTheme();
let toastTimer;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
}

if (profileToggle && profileDropdown) {
  function setProfileOpen(isOpen) {
    profileDropdown.hidden = !isOpen;
    profileToggle.setAttribute('aria-expanded', String(isOpen));
    profileToggle.setAttribute('aria-label', isOpen ? 'Close account profile' : 'Open account profile');
  }

  profileToggle.addEventListener('click', () => {
    setProfileOpen(profileToggle.getAttribute('aria-expanded') !== 'true');
  });

  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.profile-control')) setProfileOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !profileDropdown.hidden) {
      setProfileOpen(false);
      profileToggle.focus();
    }
  });

  profileDropdown.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setProfileOpen(false));
  });

  const profileSettings = document.querySelector('#profile-settings');
  if (profileSettings) {
    profileSettings.addEventListener('click', () => {
      setProfileOpen(false);
      showToast('Account settings are not available in this preview.');
    });
  }
}

if (sidebar && mobileScrim && menuToggle) {
  function setMenuOpen(isOpen) {
    sidebar.classList.toggle('is-open', isOpen);
    mobileScrim.classList.toggle('is-visible', isOpen);
    mobileScrim.hidden = !isOpen;
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
    document.body.classList.toggle('menu-open', isOpen);
  }

  menuToggle.addEventListener('click', () => {
    setMenuOpen(menuToggle.getAttribute('aria-expanded') !== 'true');
  });
  mobileScrim.addEventListener('click', () => setMenuOpen(false));
  sidebar.querySelectorAll('.nav-link').forEach((link) => {
    link.addEventListener('click', () => setMenuOpen(false));
  });
}

const weekToggle = document.querySelector('#week-toggle');
if (weekToggle) {
  weekToggle.addEventListener('click', () => {
    const isExpanded = weekToggle.getAttribute('aria-expanded') !== 'true';
    weekToggle.setAttribute('aria-expanded', String(isExpanded));
    document.querySelectorAll('.extra-schedule').forEach((row) => { row.hidden = !isExpanded; });
    weekToggle.innerHTML = isExpanded ? 'Show less <svg class="ui-arrow ui-arrow-up" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 10 4-4 4 4"/></svg>' : 'View week <svg class="ui-arrow ui-arrow-down" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
  });
}

function openConfirmation({ title, message, reference, kicker = 'REQUEST RECEIVED' }) {
  const dialogKicker = document.querySelector('#dialog-kicker');
  if (dialogKicker) dialogKicker.textContent = kicker;
  const dialogTitle = document.querySelector('#dialog-title');
  if (dialogTitle) dialogTitle.textContent = title;
  const dialogCopy = document.querySelector('#dialog-copy');
  if (dialogCopy) dialogCopy.textContent = message;
  const referenceNumber = document.querySelector('#reference-number');
  if (referenceNumber) referenceNumber.textContent = reference;
  if (resultDialog) resultDialog.showModal();
}

document.querySelectorAll('.request-link').forEach((button) => {
  button.addEventListener('click', () => {
    const service = button.dataset.service === 'Toilet cleaning'
      ? 'Public toilet cleaning'
      : button.dataset.service === 'Waste collection'
        ? 'Household waste collection'
        : 'Blocked drain maintenance';
    window.location.href = `sanitation.html?service=${encodeURIComponent(service)}`;
  });
});

const qualityReportButton = document.querySelector('#quality-report-button');
if (qualityReportButton) {
  qualityReportButton.addEventListener('click', () => {
    if (dashboardQuality) {
      const quality = dashboardQuality;
      const date = formatDashboardDate(quality.testedAt, { day: 'numeric', month: 'long' });
      openConfirmation({
        kicker: 'COMMUNITY WATER QUALITY',
        title: `Latest report · ${date}`,
        message: `${dashboardAreaName} municipal supply: free chlorine ${Number(quality.freeChlorine).toFixed(1)} mg/L and pH ${Number(quality.phLevel).toFixed(1)}. ${quality.notes || ''}`.trim(),
        reference: `${quality.source || 'WATER QUALITY REPORT'} · ${dashboardAreaName.toUpperCase()}`,
      });
      return;
    }
    openConfirmation({
      kicker: 'COMMUNITY WATER QUALITY',
      title: 'Latest water quality report',
      message: 'Water quality report data is not available right now.',
      reference: 'REPORT UNAVAILABLE',
    });
  });
}

const areaButton = document.querySelector('#area-button');
if (areaButton) {
  areaButton.addEventListener('click', () => {
    showToast(`Your dashboard is showing services for ${dashboardAreaName}.`);
  });
}

const dialogCloseButton = document.querySelector('.dialog-close');
if (dialogCloseButton && resultDialog) dialogCloseButton.addEventListener('click', () => resultDialog.close());
const dialogDoneButton = document.querySelector('.dialog-done');
if (dialogDoneButton && resultDialog) dialogDoneButton.addEventListener('click', () => resultDialog.close());
if (resultDialog) resultDialog.addEventListener('click', (event) => {
  if (event.target === resultDialog) resultDialog.close();
});

document.querySelectorAll('.nav-link').forEach((link) => {
  link.addEventListener('click', () => {
    document.querySelectorAll('.nav-link').forEach((item) => {
      item.classList.remove('is-active');
      item.removeAttribute('aria-current');
    });
    link.classList.add('is-active');
    link.setAttribute('aria-current', 'page');
  });
});

const supportChat = document.querySelector('#support-chat');
const supportChatLauncher = document.querySelector('#support-chat-launcher');
const supportChatClose = document.querySelector('#support-chat-close');
const supportChatMessages = document.querySelector('#support-chat-messages');
const supportChatForm = document.querySelector('#support-chat-form');
const supportChatInput = document.querySelector('#support-chat-input');

function appendChatMessage(message, type, link) {
  if (!supportChatMessages) return;
  const messageNode = document.createElement('div');
  messageNode.className = `chat-message chat-message-${type}`;
  const textNode = document.createElement('p');
  textNode.textContent = message;
  messageNode.append(textNode);
  if (link) {
    const linkNode = document.createElement('a');
    linkNode.className = 'chat-message-link';
    linkNode.href = link.href;
    linkNode.textContent = link.label;
    messageNode.append(linkNode);
  }
  supportChatMessages.append(messageNode);
  supportChatMessages.scrollTop = supportChatMessages.scrollHeight;
}

function formatChatStatus(status) {
  const labels = {
    received: 'Received by the ward team',
    assigned: 'Assigned to a team',
    in_progress: 'In progress',
    resolved: 'Resolved',
    closed: 'Closed',
    completed: 'Completed',
    cancelled: 'Cancelled',
  };
  return labels[status] || 'Status update unavailable';
}

function getRecentRequestSummary() {
  const lines = [];
  (dashboardRecentIssues || []).forEach((issue) => {
    const date = formatDashboardDate(issue.createdAt, { day: 'numeric', month: 'short' });
    lines.push(`${issue.referenceCode} · ${issue.issueType} · ${formatChatStatus(issue.status)} · ${date}`);
  });
  (dashboardRecentSanitationRequests || []).forEach((request) => {
    const date = formatDashboardDate(request.createdAt, { day: 'numeric', month: 'short' });
    lines.push(`${request.referenceCode} · ${request.serviceType} · ${formatChatStatus(request.status)} · ${date}`);
  });
  return lines;
}

function getSupportAnswer(question) {
  const normalized = question.toLowerCase().replace(/[’']/g, '');
  if (/\b(hello|hi|hey|who are you|what can you do)\b/.test(normalized)) {
    return { text: 'I’m the Jal Sewa support assistant for your water and sanitation dashboard. I can explain local schedules and services, help you report a concern, and show recent request statuses when they are available.' };
  }
  if (/\b(urgent|emergency|unsafe|sick|illness|poison)\b/.test(normalized)) {
    return { text: 'If anyone may be in immediate danger, contact your local emergency or municipal helpline. If you suspect a water-quality problem, avoid drinking or cooking with the affected water until local officials advise it is safe, and report the concern to your ward team.', link: { href: 'report.html?type=water-quality', label: 'Report a water concern' } };
  }
  const asksForRequestStatus = /\b(track|tracking|reference|submitted|my report|my request|complaint status|request status|report status)\b/.test(normalized)
    || (/\bstatus\b/.test(normalized) && /\b(report|request|complaint)\b/.test(normalized));
  if (asksForRequestStatus) {
    if (!dashboardDataLoaded) return { text: 'I can’t load your recent request history right now. After you submit a report or service request, its reference number appears in the confirmation. Keep that number and share it with support if you need an update.', link: { href: 'mailto:help@jalsewa.example', label: 'Contact support' } };
    const requests = getRecentRequestSummary();
    if (!requests.length) return { text: 'There are no recent reports or sanitation requests on your dashboard. After you submit one, its reference number will appear in the confirmation.' };
    return { text: `Here are your latest requests (reference · type · status · date):\n${requests.join('\n')}\n\nThe status shows the latest update available on your dashboard. Contact support with a reference number if you need more detail.`, link: { href: 'mailto:help@jalsewa.example', label: 'Contact support' } };
  }
  if (/\b(quality|safe|chlorine|ph|taste|smell|colour|color|contaminat)\b/.test(normalized)) {
    if (dashboardDataLoaded && dashboardQuality) {
      const date = formatDashboardDate(dashboardQuality.testedAt);
      const result = dashboardQuality.result === 'safe' ? 'The latest test is marked within the safe range' : dashboardQuality.result === 'unsafe' ? 'The latest test is marked unsafe' : 'The latest test requires follow-up';
      const measurements = `Free chlorine: ${Number(dashboardQuality.freeChlorine).toFixed(1)} mg/L; pH: ${Number(dashboardQuality.phLevel).toFixed(1)}.`;
      const notes = dashboardQuality.notes ? ` ${dashboardQuality.notes}` : '';
      return { text: `${result} for ${dashboardAreaName}, tested ${date}. ${measurements}${notes} Test results describe that sample and time; follow current local health guidance if you notice a change.`, link: { href: '#water-quality', label: 'View water quality details' } };
    }
    return { text: 'I can’t load the latest water quality status right now. If the water looks, smells, or tastes unusual, avoid drinking it and report the concern to your local team.', link: { href: 'report.html?type=water-quality', label: 'Report a water concern' } };
  }
  if (/\b(save water|conserve|conservation|water saving|reduce water|water use)\b/.test(normalized)) {
    return { text: 'A few useful ways to save water:\n• Fix dripping taps and leaks promptly.\n• Turn off the tap while brushing or soaping dishes.\n• Run washing machines only with a full load.\n• Reuse suitable rinse water for plants or cleaning.\n• Store drinking water in a clean, covered container and take only what you need.' };
  }
  if (/\b(report|complaint|problem|issue|leak|broken|blocked|outage|no water|missed pickup|low pressure|stopped)\b/.test(normalized)) {
    return { text: 'You can report a water interruption, leaking pipe, low pressure, water-quality concern, blocked drain or standing water, missed waste pickup, or a public toilet issue. Choose the issue type, describe what happened, and enter a street or landmark. A photo is optional (up to 10 MB). Your ward team receives the report and a reference number is shown after successful submission.', link: { href: 'report.html', label: 'Open the issue report form' } };
  }
  if (/\b(sanitation|toilet|waste|garbage|collection|drain|cleaning|pickup|standing water|bulk waste)\b/.test(normalized)) {
    const serviceInfo = dashboardDataLoaded && dashboardServices && dashboardServices.length
      ? ` Services in ${dashboardAreaName}: ${dashboardServices.map((service) => `${service.serviceName} (${service.status.replace('_', ' ')})`).join('; ')}.`
      : '';
    return { text: `Sanitation requests include public toilet cleaning, household or bulk waste pickup, blocked-drain maintenance, standing-water removal, and other sanitation concerns. Choose the service, enter its location, and optionally add details (up to 300 characters). The team’s latest service listing is shown here.${serviceInfo}`, link: { href: 'sanitation.html', label: 'View sanitation services and request help' } };
  }
  if (/\b(water|supply|schedule|pressure|tap|when|delay|delayed|interruption)\b/.test(normalized)) {
    if (dashboardDataLoaded && dashboardSchedules) {
      const upcoming = getUpcomingSupplies(dashboardSchedules, 4);
      if (upcoming.length) {
        const scheduleLines = upcoming.map((schedule) => {
          const time = formatSupplyTime(schedule.startTime);
          const date = formatDashboardDate(schedule.date, { weekday: 'short', day: 'numeric', month: 'short' });
          const status = schedule.status === 'delayed' ? ' (delayed)' : '';
          return `• ${date}, ${time.time} ${time.period}${status}`;
        });
        const note = upcoming[0].status === 'delayed' && upcoming[0].note ? ` Update: ${upcoming[0].note}` : '';
        return { text: `Upcoming water supply for ${dashboardAreaName}:\n${scheduleLines.join('\n')}\n\nThese are scheduled times and may change.${note}`, link: { href: '#water-supply', label: 'Open the full water schedule' } };
      }
      return { text: `I can’t find an upcoming water supply schedule for ${dashboardAreaName} right now. Please contact the community team for an update.`, link: { href: 'mailto:help@jalsewa.example', label: 'Email support' } };
    }
    return { text: 'I can’t load your water schedule right now. Please check the dashboard again shortly or contact support.', link: { href: 'mailto:help@jalsewa.example', label: 'Email support' } };
  }
  if (/\b(help|support|person|human|contact|email)\b/.test(normalized)) {
    return { text: `For help from the community team, email help@jalsewa.example. Include your service area (${dashboardAreaName}), a short description, and any request reference number. For an urgent health or safety concern, contact your local municipal helpline.`, link: { href: 'mailto:help@jalsewa.example', label: 'Email Jal Sewa support' } };
  }
  return { text: 'I can help with upcoming water schedules, water quality results, reporting leaks or service problems, checking recent request status, sanitation requests, and water-saving tips. Try asking “How do I report a leak?” or “How can I save water?”', link: { href: 'mailto:help@jalsewa.example', label: 'Contact support' } };
}

if (supportChat && supportChatLauncher && supportChatClose && supportChatMessages && supportChatForm && supportChatInput) {
  function setSupportChatOpen(isOpen) {
    supportChat.hidden = !isOpen;
    supportChat.setAttribute('aria-hidden', String(!isOpen));
    supportChatLauncher.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) supportChatInput.focus();
    else supportChatLauncher.focus();
  }

  supportChatLauncher.addEventListener('click', () => setSupportChatOpen(true));
  supportChatClose.addEventListener('click', () => setSupportChatOpen(false));
  supportChatForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const question = supportChatInput.value.trim();
    if (!question) return;
    appendChatMessage(question, 'user');
    supportChatInput.value = '';
    const answer = getSupportAnswer(question);
    appendChatMessage(answer.text, 'bot', answer.link);
  });
  document.querySelectorAll('[data-chat-question]').forEach((button) => {
    button.addEventListener('click', () => {
      supportChatInput.value = button.dataset.chatQuestion || '';
      supportChatForm.requestSubmit();
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !supportChat.hidden) setSupportChatOpen(false);
  });
}
