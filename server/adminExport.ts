import * as XLSX from 'xlsx';

function sanitizeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str =
    typeof value === 'object' ? JSON.stringify(value) : String(value);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function toIsoDateOnly(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function formatReadableDateTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function isWithinDateRange(iso: string | null | undefined, fromDate?: string, toDate?: string): boolean {
  if (!fromDate && !toDate) return true;
  const dateOnly = toIsoDateOnly(iso);
  if (!dateOnly) return false;
  if (fromDate && dateOnly < fromDate) return false;
  if (toDate && dateOnly > toDate) return false;
  return true;
}

export interface AuditExportUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  createdAt: string;
  leftAt?: string | null;
  lastSeenAt: string;
}

export interface AuditExportLogRow {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string;
  detail: string;
  createdAt: string;
}

export function buildAuditExcelBuffer(params: {
  auditRows: AuditExportLogRow[];
  userRows: AuditExportUserRow[];
  fromDate?: string;
  toDate?: string;
  dateField?: 'all' | 'activity' | 'joined' | 'left';
}): Buffer {
  const fromDate = (params.fromDate || '').trim();
  const toDate = (params.toDate || '').trim();
  const dateField = params.dateField || 'all';

  const userById = new Map(params.userRows.map((u) => [u.id, u]));
  const userByEmail = new Map(
    params.userRows.map((u) => [u.email.trim().toLowerCase(), u])
  );

  const filteredAudit = params.auditRows.filter((entry) => {
    const actor =
      userById.get(entry.actorId) ||
      userByEmail.get(entry.actorEmail.trim().toLowerCase());
    if (!fromDate && !toDate) return true;
    if (dateField === 'activity') {
      return isWithinDateRange(entry.createdAt, fromDate, toDate);
    }
    if (dateField === 'joined') {
      return isWithinDateRange(actor?.createdAt, fromDate, toDate);
    }
    if (dateField === 'left') {
      return isWithinDateRange(actor?.leftAt, fromDate, toDate);
    }
    return (
      isWithinDateRange(entry.createdAt, fromDate, toDate) ||
      isWithinDateRange(actor?.createdAt, fromDate, toDate) ||
      isWithinDateRange(actor?.leftAt, fromDate, toDate)
    );
  });

  const filteredUsers = params.userRows.filter((u) => {
    if (!fromDate && !toDate) return true;
    if (dateField === 'joined') {
      return isWithinDateRange(u.createdAt, fromDate, toDate);
    }
    if (dateField === 'left') {
      return isWithinDateRange(u.leftAt, fromDate, toDate);
    }
    if (dateField === 'activity') {
      return isWithinDateRange(u.lastSeenAt, fromDate, toDate);
    }
    return (
      isWithinDateRange(u.createdAt, fromDate, toDate) ||
      isWithinDateRange(u.leftAt, fromDate, toDate) ||
      isWithinDateRange(u.lastSeenAt, fromDate, toDate)
    );
  });

  const auditSheetData = filteredAudit.map((entry) => {
    const actor =
      userById.get(entry.actorId) ||
      userByEmail.get(entry.actorEmail.trim().toLowerCase());
    return {
      'Timestamp (UTC)': sanitizeCell(formatReadableDateTime(entry.createdAt)),
      'Activity Date': sanitizeCell(toIsoDateOnly(entry.createdAt)),
      'Actor Email': sanitizeCell(entry.actorEmail),
      'Actor Role': sanitizeCell(entry.actorRole),
      Action: sanitizeCell(entry.action),
      Entity: sanitizeCell(entry.entity),
      'Entity ID': sanitizeCell(entry.entityId),
      Detail: sanitizeCell(entry.detail),
      'Joined Date': sanitizeCell(toIsoDateOnly(actor?.createdAt)),
      'Left / Exit Date': sanitizeCell(toIsoDateOnly(actor?.leftAt) || 'Active'),
      'Current Status': sanitizeCell(actor?.status || '—'),
    };
  });

  const usersSheetData = filteredUsers.map((u) => ({
    'User ID': sanitizeCell(u.id),
    Name: sanitizeCell(u.name),
    Email: sanitizeCell(u.email),
    Role: sanitizeCell(u.role),
    Status: sanitizeCell(u.status),
    'Joined Date': sanitizeCell(toIsoDateOnly(u.createdAt)),
    'Joined At (UTC)': sanitizeCell(formatReadableDateTime(u.createdAt)),
    'Left / Exit Date': sanitizeCell(toIsoDateOnly(u.leftAt) || ''),
    'Left At (UTC)': sanitizeCell(u.leftAt ? formatReadableDateTime(u.leftAt) : ''),
    'Last Active Date': sanitizeCell(toIsoDateOnly(u.lastSeenAt)),
  }));

  const wb = XLSX.utils.book_new();

  const auditSheet = XLSX.utils.json_to_sheet(
    auditSheetData.length > 0
      ? auditSheetData
      : [
          {
            'Timestamp (UTC)': 'No audit log entries match the selected date filter',
            'Activity Date': '',
            'Actor Email': '',
            'Actor Role': '',
            Action: '',
            Entity: '',
            'Entity ID': '',
            Detail: '',
            'Joined Date': '',
            'Left / Exit Date': '',
            'Current Status': '',
          },
        ]
  );
  auditSheet['!cols'] = [
    { wch: 22 },
    { wch: 13 },
    { wch: 28 },
    { wch: 12 },
    { wch: 22 },
    { wch: 14 },
    { wch: 18 },
    { wch: 48 },
    { wch: 13 },
    { wch: 16 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, auditSheet, 'Audit Log');

  const usersSheet = XLSX.utils.json_to_sheet(
    usersSheetData.length > 0
      ? usersSheetData
      : [
          {
            'User ID': 'No users match the selected date filter',
            Name: '',
            Email: '',
            Role: '',
            Status: '',
            'Joined Date': '',
            'Joined At (UTC)': '',
            'Left / Exit Date': '',
            'Left At (UTC)': '',
            'Last Active Date': '',
          },
        ]
  );
  usersSheet['!cols'] = [
    { wch: 20 },
    { wch: 22 },
    { wch: 28 },
    { wch: 12 },
    { wch: 12 },
    { wch: 13 },
    { wch: 22 },
    { wch: 16 },
    { wch: 22 },
    { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, usersSheet, 'Users Join & Exit');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildTableCsv(rows: Record<string, any>[]): string {
  if (!rows.length) {
    return '';
  }
  const keys = Object.keys(rows[0]);
  const header = keys.map((k) => `"${sanitizeCell(k).replace(/"/g, '""')}"`).join(',');
  const lines = rows.map((row) =>
    keys
      .map((k) => `"${sanitizeCell(row[k]).replace(/"/g, '""')}"`)
      .join(',')
  );
  return [header, ...lines].join('\n');
}

export function buildAllDataExcelBuffer(tables: Record<string, Record<string, any>[]>): Buffer {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(tables)) {
    const safeName = name.slice(0, 31);
    const cleaned = rows.map((row) => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        out[k] = sanitizeCell(v);
      }
      return out;
    });
    const sheet = XLSX.utils.json_to_sheet(
      cleaned.length > 0 ? cleaned : [{ Note: `No rows in ${name}` }]
    );
    XLSX.utils.book_append_sheet(wb, sheet, safeName);
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
