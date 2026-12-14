import {
  LineChart,
  Line,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import type { Item } from "./types";

export function Trend({ item, cutoff }: { item: Item; cutoff: string }) {
  const { method, daily, test, baseline } = item.forecast;
  const tested = test.method ?? method;
  const score = test.scores?.[tested];
  const rows = [
    ...item.history.map((r) => ({ ...r, predicted: null })),
    ...daily.map((predicted, i) => ({
      date: new Date(Date.parse(cutoff + "T00:00:00Z") + 86400000 * (i + 1))
        .toISOString()
        .slice(0, 10),
      observed: null,
      demand: null,
      stockout: null,
      predicted,
    })),
  ];
  return (
    <section className="plan-trend">
      <p className="eyebrow">Daily quantities · {item.unit}</p>
      <h2>{item.name}</h2>
      <p>
        {item.observed} usable days in the past year. Gaps mark unknown demand. Stockouts can
        hide lost sales.
      </p>
      <div aria-hidden="true" className="mt-4">
        <ResponsiveContainer width="100%" height={216} minWidth={0}>
          <LineChart data={rows} accessibilityLayer={false} margin={{ right: 16, top: 12 }}>
            <CartesianGrid vertical={false} stroke="#d6dfd8" />
            <XAxis dataKey="date" minTickGap={26} tickFormatter={(d: string) => d.slice(5)} />
            <YAxis width={43} allowDecimals={item.unit === "kg"} />
            <Tooltip />
            <Line
              dataKey="observed"
              name="Recorded sales"
              stroke="#536558"
              strokeDasharray="2 3"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="demand"
              name="Observed demand"
              stroke="#155541"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="predicted"
              name="Forecast"
              stroke="#b44b18"
              strokeDasharray="6 3"
              strokeWidth={3}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p>Dotted · recorded sales &nbsp; Solid · uncensored demand &nbsp; Dashed · forecast</p>
      <details>
        <summary>View daily quantities</summary>
        <div className="plan-table" tabIndex={0} role="region" aria-label="Daily chart values">
          <table>
            <caption>Daily sales, demand and forecast ({item.unit})</caption>
            <thead>
              <tr>
                {["Date", "Sales", "Demand", "Stockout", "Forecast"].map((v) => (
                  <th scope="col" key={v}>
                    {v}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.date}>
                  <th scope="row">{r.date}</th>
                  <td>{r.observed ?? "—"}</td>
                  <td>{r.demand ?? "—"}</td>
                  <td>{r.stockout === null ? "—" : r.stockout ? "Yes" : "No"}</td>
                  <td>{r.predicted ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <h3>Historical error</h3>
      {score ? (
        <>
          {tested !== method && <p>Historical method · {tested}. No current forecast.</p>}
          <p>
            {test.start} – {test.end} · {score.n} held-out days · {item.unit} per day
          </p>
          <p>
            MAE {score.mae.toFixed(3)} · RMSE {score.rmse.toFixed(3)} · Bias{" "}
            {score.bias.toFixed(3)} · WAPE{" "}
            {score.wape === null ? "unavailable" : (100 * score.wape).toFixed(1) + "%"}
          </p>
          <p>
            MAE improvement over {baseline} baseline{" "}
            {score.improvement === null
              ? "unavailable"
              : (100 * score.improvement).toFixed(1) + "%"}
          </p>
        </>
      ) : (
        <p>No complete test window. Historical error unavailable.</p>
      )}
      <p>Uncertainty has no calibrated interval. Past errors may differ from future errors.</p>
    </section>
  );
}
