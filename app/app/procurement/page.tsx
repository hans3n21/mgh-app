import { redirect } from 'next/navigation';

// Einkauf gehoert jetzt zum Lager (Reiter "Einkauf"); alte Links fuehren dorthin.
export default function ProcurementRedirect() {
  redirect('/app/lager/einkauf');
}
