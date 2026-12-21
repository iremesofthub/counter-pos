export function PageHeader({ title, description, action }: { crumb?: string; title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-muted">{description}</p>
      </div>
      {action}
    </div>
  );
}
