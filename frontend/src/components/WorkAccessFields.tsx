import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Employment, WorkAccess, WorkShift } from "@/lib/types";

const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const dateParts = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const display = (value?: string | null) => value ? dateParts.format(new Date(value)).replace(" ", "T") : "";

export function WorkAccessFields({ value, onChange }: {
  value: WorkAccess | null;
  onChange: (policy: WorkAccess | null) => void;
}) {
  function shiftAt(index: number, shift: WorkShift) {
    if (value) onChange({ ...value, shifts: value.shifts.map((row, position) => position === index ? shift : row) });
  }

  return <fieldset className="col-span-2 space-y-2 rounded border border-border p-3">
    <legend className="px-1 text-sm font-semibold">Vínculo e jornadas autorizadas</legend>
    <label className="block text-sm">Vínculo
      <select aria-label="Vínculo" className="ml-2 rounded border border-border bg-panel p-1" value={value?.employment ?? ""} onChange={event => {
        const employment = event.target.value as Employment | "";
        onChange(employment ? { shifts: [], ...value, employment } : null);
      }}>
        <option value="">Acesso sem restrições</option>
        <option value="efetivo">Efetivo</option>
        <option value="temporario">Temporário</option>
        <option value="freelancer">Freelancer</option>
      </select>
    </label>
    {value && <>
      <p className="text-xs text-muted-foreground">Horários de São Paulo. Uma jornada com término anterior ao início continua no dia seguinte.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs">Início do acesso<Input type="datetime-local" value={display(value.starts_at)} onChange={event =>
          onChange({ ...value, starts_at: event.target.value ? `${event.target.value}:00-03:00` : null })} /></label>
        <label className="text-xs">Término do acesso<Input type="datetime-local" value={display(value.ends_at)} onChange={event =>
          onChange({ ...value, ends_at: event.target.value ? `${event.target.value}:00-03:00` : null })} /></label>
      </div>
      {value.shifts.map((shift, index) => <div key={index} className="flex flex-wrap items-end gap-2 text-xs">
        <label>Dia de início<select className="block rounded border border-border bg-panel p-1" value={shift.weekday} onChange={event =>
          shiftAt(index, { ...shift, weekday: Number(event.target.value) })}>{days.map((day, dayIndex) => <option key={day} value={dayIndex}>{day}</option>)}</select></label>
        <label>Início da jornada<Input type="time" value={shift.start} onChange={event => shiftAt(index, { ...shift, start: event.target.value })} /></label>
        <label>Término da jornada<Input type="time" value={shift.end} onChange={event => shiftAt(index, { ...shift, end: event.target.value })} /></label>
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...value, shifts: value.shifts.filter((_, position) => position !== index) })}>Remover jornada</Button>
      </div>)}
      <Button type="button" size="sm" variant="outline" disabled={value.shifts.length >= 35}
        onClick={() => onChange({ ...value, shifts: [...value.shifts, { weekday: 0, start: "08:00", end: "17:00" }] })}>Adicionar jornada</Button>
    </>}
  </fieldset>;
}
