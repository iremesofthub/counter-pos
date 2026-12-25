"use client";

import { PageHeader } from "@/components/PageHeader";
import { PrinterForm } from "./PrinterForm";

export default function PrinterPage() {
  return (
    <>
      <PageHeader title="Printers" description="Each counter or tablet has its own printer settings." />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <PrinterForm slot="receipt" />
        <PrinterForm slot="kitchen" />
      </div>
    </>
  );
}
