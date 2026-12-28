import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { todayInJst } from "@shared/inventorySnapshot";

export function YahooDateEditor() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [estimated, setEstimated] = useState(false);
  const utils = trpc.useUtils();
  const list = trpc.inventory.yahooShipment.list.useQuery(undefined, {
    enabled: open,
    refetchOnWindowFocus: false,
  });
  type Row = NonNullable<typeof list.data>[number];
  const [selected, setSelected] = useState<Row[]>([]);
  const correct = trpc.inventory.yahooShipment.correct.useMutation({
    onSuccess: async result => {
      const missing = result.labels - result.synced;
      if (missing > 0)
        toast.warning(
          "取引ハブに保存しました。出品シート未反映 " +
            missing +
            "件。商品IDを確認し同じ日付で再保存できます。",
          { duration: 12000 }
        );
      else
        toast.success(
          "発送日を保存しました。出庫履歴のみ " +
            result.historyOnly +
            "点、個体QR連動 " +
            result.labels +
            "点"
        );
      setSelected([]);
      setOpen(false);
      await Promise.all([
        utils.inventory.yahooShipment.list.invalidate(),
        utils.inventory.deliveryHistory.invalidate(),
        utils.inventory.monthlyReport.preview.invalidate(),
        utils.inventory.workLogs.invalidate(),
      ]);
    },
  });
  const keyword = search.trim().toLowerCase();
  const rows = (list.data ?? []).filter(r =>
    [r.no, r.day, ...r.labelIds, ...r.items.map(i => i.title)]
      .join(" ")
      .toLowerCase()
      .includes(keyword)
  );
  const quantity = selected.reduce((n, r) => n + r.quantity, 0);
  const unlinked = selected
    .filter(r => !r.labelIds.length)
    .reduce((n, r) => n + r.quantity, 0);
  function choose(next: Row[]) {
    if (next.length > 100) {
      toast.error("一度に100履歴まで選べます");
      return;
    }
    if (!selected.length && next.length) {
      setDay(next[0].day);
      setEstimated(next[0].no.includes("-推定"));
    }
    setSelected(next);
    correct.reset();
  }
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setSearch("");
          setSelected([]);
          setDay("");
          setEstimated(false);
          correct.reset();
          setOpen(true);
        }}
      >
        <CalendarDays className="mr-1 h-4 w-4" />
        ヤフオク発送日を修正
      </Button>
      <Dialog
        open={open}
        onOpenChange={v => {
          if (!correct.isPending) setOpen(v);
        }}
      >
        <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>ヤフオク発送日を修正</DialogTitle>
            <DialogDescription>
              出庫済みの履歴を選び、新しい日付を指定します。在庫数は変わりません。取り消し済みの履歴は除外しています。
            </DialogDescription>
          </DialogHeader>
          <fieldset className="min-w-0 space-y-3" disabled={correct.isPending}>
            <div className="flex gap-2">
              <Input
                type="search"
                aria-label="出庫履歴を絞り込み"
                placeholder="QR・品名・出庫No・日付で絞り込み"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!rows.length || rows.length > 100}
                onClick={() => choose(rows)}
              >
                表示分を選択
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => choose([])}
              >
                全解除
              </Button>
            </div>
            <div className="max-h-[37vh] divide-y overflow-auto rounded-md border text-sm">
              {list.isLoading ? (
                <p className="p-4">読み込み中…</p>
              ) : list.error ? (
                <p role="alert" className="p-4 text-destructive">
                  出庫履歴を取得できません。
                  <Button variant="link" onClick={() => list.refetch()}>
                    再読込
                  </Button>
                </p>
              ) : !rows.length ? (
                <p className="p-4">該当する履歴はありません。</p>
              ) : (
                rows.map(row => {
                  const checked = selected.some(s => s.id === row.id);
                  return (
                    <label
                      key={row.id}
                      className="flex cursor-pointer items-start gap-3 p-3 hover:bg-muted has-[:checked]:bg-emerald-50"
                    >
                      <input
                        className="mt-1"
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          choose(
                            checked
                              ? selected.filter(r => r.id !== row.id)
                              : [...selected, row]
                          )
                        }
                      />
                      <span className="flex-1 break-all">
                        <span className="block font-medium">
                          {row.day}　{row.no}
                        </span>
                        {row.items
                          .map(i => i.title + " ×" + i.quantity)
                          .join("、")}
                        <span className="block text-muted-foreground">
                          {row.labelIds.join("、") || "QR連携なし・履歴のみ"}
                        </span>
                      </span>
                      <span>{row.quantity}点</span>
                    </label>
                  );
                })
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm font-medium">
                変更後の発送日（日本時間）
                <Input
                  type="date"
                  min="2000-01-01"
                  max={todayInJst()}
                  value={day}
                  onChange={e => setDay(e.target.value)}
                />
              </label>
              <label className="text-sm">
                <input
                  type="checkbox"
                  checked={estimated}
                  onChange={e => setEstimated(e.target.checked)}
                />{" "}
                推定日として記録
              </label>
            </div>
            <p className="text-sm">
              選択中 {selected.length}履歴・{quantity}
              点。出庫日と出庫Noを更新し、個体QRがある場合はラベルと出品シートの発送日も更新します。
            </p>
            {unlinked > 0 && (
              <p className="text-sm text-amber-800">
                {unlinked}点はQRが紐づいていないため、出庫履歴だけを変更します。
              </p>
            )}
            {correct.error && (
              <p role="alert" className="text-sm text-destructive">
                {correct.error.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                閉じる
              </Button>
              <Button
                type="button"
                disabled={
                  !day ||
                  day > todayInJst() ||
                  !selected.length ||
                  !!list.error ||
                  list.isFetching
                }
                onClick={() => {
                  if (
                    !window.confirm(
                      selected.length +
                        "履歴（" +
                        quantity +
                        "点）を " +
                        day +
                        (estimated ? "（推定）" : "") +
                        " に変更しますか？" +
                        (unlinked
                          ? " うち" + unlinked + "点は出庫履歴のみです。"
                          : "")
                    )
                  )
                    return;
                  correct.mutate({
                    day,
                    estimated,
                    selected: selected.map(({ id, no, timestamp, items }) => ({
                      id,
                      no,
                      timestamp,
                      items,
                    })),
                  });
                }}
              >
                {correct.isPending ? "保存中…" : "変更を保存"}
              </Button>
            </div>
          </fieldset>
        </DialogContent>
      </Dialog>
    </>
  );
}
