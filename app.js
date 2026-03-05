const drivers = [
  {
    id: 'D-01',
    name: 'Marco Bianchi',
    availability: 'Lun–Ven 06:00–18:00',
    shift: ['2026-03-05T06:00', '2026-03-05T14:00'],
    status: 'Conforme'
  },
  {
    id: 'D-02',
    name: 'Luca Rossi',
    availability: 'Lun–Sab 08:00–20:00',
    shift: ['2026-03-05T10:00', '2026-03-05T20:00'],
    status: 'Rischio pausa guida'
  },
  {
    id: 'D-03',
    name: 'Giulia Neri',
    availability: 'Ricorrente 14:00–23:00',
    shift: ['2026-03-05T14:00', '2026-03-05T23:00'],
    status: 'Conforme'
  }
];

const vehicles = [
  { id: 'V-11', plate: 'FX123YZ', model: 'Mercedes E', block: null, assignment: ['D-01', '06:00', '14:00'] },
  { id: 'V-12', plate: 'GF456KL', model: 'Tesla Model Y', block: 'Ricarica 14:00–15:30', assignment: null },
  { id: 'V-13', plate: 'AB789CD', model: 'BMW i5', block: null, assignment: ['D-03', '14:00', '23:00'] }
];

const legalLimits = {
  maxDriveMinutesDaily: 540,
  requiredBreakMinutes: 45,
  minRestMinutes: 660,
  changeBufferMinutes: 15
};

const auditEntries = [
  {
    user: 'dispatcher@vtc.local',
    ts: '2026-03-05 07:35',
    action: 'Aggiornato turno D-01',
    before: '06:00-13:00',
    after: '06:00-14:00'
  },
  {
    user: 'fleet@vtc.local',
    ts: '2026-03-05 08:10',
    action: 'Vehicle block V-12',
    before: 'Nessun blocco',
    after: 'Ricarica 14:00-15:30'
  }
];

function formatShift([start, end]) {
  return `${start.slice(11)} - ${end.slice(11)}`;
}

function seedTables() {
  const shiftTable = document.getElementById('shift-table');
  shiftTable.innerHTML = drivers
    .map(
      (d) => `
      <tr>
        <td class="py-2 font-medium text-slate-900">${d.name}</td>
        <td class="py-2">${d.availability}</td>
        <td class="py-2">${formatShift(d.shift)}</td>
        <td class="py-2">
          <span class="px-2 py-1 rounded-full text-xs ${d.status === 'Conforme' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}">${d.status}</span>
        </td>
      </tr>`
    )
    .join('');

  const fleetGrid = document.getElementById('fleet-grid');
  fleetGrid.innerHTML = vehicles
    .map((v) => {
      const assignment = v.assignment
        ? `<p class="text-sm text-slate-600 mt-2">Driver: <strong>${v.assignment[0]}</strong> • ${v.assignment[1]}-${v.assignment[2]}</p>`
        : '<p class="text-sm text-slate-500 mt-2">Nessun assignment attivo</p>';

      return `
        <article class="border border-slate-200 rounded-xl p-4">
          <p class="text-xs uppercase tracking-wide text-slate-400">${v.id}</p>
          <h4 class="font-semibold text-slate-900">${v.plate} · ${v.model}</h4>
          ${assignment}
          <p class="mt-2 text-xs ${v.block ? 'text-rose-600' : 'text-emerald-600'}">${v.block ? `Block: ${v.block}` : 'Disponibile'}</p>
        </article>`;
    })
    .join('');

  const driverSelect = document.querySelector('select[name="driver"]');
  const vehicleSelect = document.querySelector('select[name="vehicle"]');

  driverSelect.innerHTML = drivers.map((d) => `<option value="${d.id}">${d.name} (${d.id})</option>`).join('');
  vehicleSelect.innerHTML = vehicles.map((v) => `<option value="${v.id}">${v.plate} (${v.id})</option>`).join('');

  renderAudit();
}

function renderAudit() {
  const list = document.getElementById('audit-log');
  list.innerHTML = auditEntries
    .map(
      (a) => `<li class="p-3 rounded-lg border border-slate-200">
      <p class="font-medium text-slate-900">${a.action}</p>
      <p class="text-xs text-slate-500">${a.ts} • ${a.user}</p>
      <p class="text-xs mt-2 text-slate-600">Before: ${a.before}</p>
      <p class="text-xs text-slate-600">After: ${a.after}</p>
    </li>`
    )
    .join('');
}

function initTabs() {
  const buttons = document.querySelectorAll('.tab-btn');
  const panels = document.querySelectorAll('.tab-panel');

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      buttons.forEach((b) => b.classList.remove('bg-white/10'));
      button.classList.add('bg-white/10');

      panels.forEach((panel) => panel.classList.add('hidden'));
      document.getElementById(button.dataset.tab).classList.remove('hidden');
    });
  });
}

function overlaps(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

function validateDispatch(payload) {
  const selectedDriver = drivers.find((d) => d.id === payload.driver);
  const selectedVehicle = vehicles.find((v) => v.id === payload.vehicle);
  if (!selectedDriver || !selectedVehicle) {
    return { ok: false, reason: 'Autista o veicolo non validi.' };
  }

  const pickup = new Date(payload.pickup);
  const dropoff = new Date(pickup.getTime() + payload.duration * 60000);
  const shiftStart = new Date(selectedDriver.shift[0]);
  const shiftEnd = new Date(selectedDriver.shift[1]);

  if (pickup < shiftStart || dropoff > shiftEnd) {
    return { ok: false, reason: 'Corsa fuori turno autista (hard rule).' };
  }

  if (selectedVehicle.block) {
    return { ok: false, reason: 'Veicolo in block operativo: assegnazione vietata.' };
  }

  if (!selectedVehicle.assignment || selectedVehicle.assignment[0] !== selectedDriver.id) {
    return { ok: false, reason: 'Manca vehicle assignment coerente con il turno.' };
  }

  const estDriveToday = payload.duration + payload.buffer;
  if (estDriveToday > legalLimits.maxDriveMinutesDaily) {
    return { ok: false, reason: 'Superato limite guida giornaliera OLR2.' };
  }

  const bufferEnd = new Date(dropoff.getTime() + legalLimits.changeBufferMinutes * 60000);
  if (overlaps(pickup, bufferEnd, shiftEnd, new Date(shiftEnd.getTime() + 1))) {
    return { ok: false, reason: 'Buffer cambio autista non rispettato.' };
  }

  return { ok: true, reason: 'Corsa conforme e registrata in audit.' };
}

function initDispatchForm() {
  const form = document.getElementById('dispatch-form');
  const msg = document.getElementById('dispatch-message');

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const payload = {
      cliente: data.get('cliente'),
      driver: data.get('driver'),
      vehicle: data.get('vehicle'),
      pickup: data.get('pickup'),
      route: data.get('route'),
      duration: Number(data.get('duration')),
      buffer: Number(data.get('buffer'))
    };

    const result = validateDispatch(payload);

    if (!result.ok) {
      msg.className = 'text-sm text-rose-600';
      msg.textContent = result.reason;
      return;
    }

    msg.className = 'text-sm text-emerald-700';
    msg.textContent = result.reason;

    auditEntries.unshift({
      user: 'dispatcher@vtc.local',
      ts: new Date().toISOString().slice(0, 16).replace('T', ' '),
      action: `Creata corsa ${payload.cliente}`,
      before: 'N/A',
      after: `${payload.driver} • ${payload.vehicle} • ${payload.route}`
    });

    renderAudit();
    form.reset();
  });
}

seedTables();
initTabs();
initDispatchForm();
