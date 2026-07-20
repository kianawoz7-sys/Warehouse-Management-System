"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber } from "@/lib/utils";

export type MovementPoint = { date: string; masuk: number; keluar: number };

export function MovementChart({ data }: { data: MovementPoint[] }) {
  return (
    <div className="h-72 w-full" aria-label="Grafik movement masuk dan keluar">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 12, right: 12, bottom: 0, left: -20 }}>
          <defs>
            <linearGradient id="incoming" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#1060ff" stopOpacity={0.22} /><stop offset="95%" stopColor="#1060ff" stopOpacity={0} /></linearGradient>
            <linearGradient id="outgoing" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#e52228" stopOpacity={0.15} /><stop offset="95%" stopColor="#e52228" stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid stroke="#eceef2" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#737987" }} />
          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#737987" }} />
          <Tooltip formatter={(value) => formatNumber(value)} contentStyle={{ borderRadius: 6, border: "1px solid #dfe1e6", boxShadow: "0 6px 24px rgba(0,0,0,.08)", fontSize: 12 }} />
          <Area type="monotone" dataKey="masuk" name="Masuk" stroke="#1060ff" strokeWidth={2} fill="url(#incoming)" />
          <Area type="monotone" dataKey="keluar" name="Keluar" stroke="#e52228" strokeWidth={2} fill="url(#outgoing)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
