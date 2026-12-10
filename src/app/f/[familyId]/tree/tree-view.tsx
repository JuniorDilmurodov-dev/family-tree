"use client";

import { memo, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  useReactFlow,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { FamilyGraph, hasHiddenFamily, visiblePeople, type Gender, type Rel } from "@/lib/tree/graph";
import { layoutTree, NODE_H, NODE_W, PHOTO_Y } from "@/lib/tree/layout";

export type TreePerson = {
  id: string;
  firstName: string;
  lastName: string | null;
  gender: Gender;
  years: string;
  deceased: boolean;
  thumb: string | null;
  initials: string;
  order: string;
};

type PersonNodeData = TreePerson & {
  isMe: boolean;
  isRoot: boolean;
  expandable: boolean;
  expanded: boolean;
  onToggle: (id: string) => void;
};
type PersonNode = Node<PersonNodeData, "person">;

type Props = {
  familyId: string;
  people: TreePerson[];
  rels: Rel[];
  /** Shows the "Find me" button. */
  meId: string | null;
  /** Gets the "you" badge. */
  highlightId: string | null;
  rootId: string;
  focusId: string | null;
};

export function TreeView(props: Props) {
  return (
    <ReactFlowProvider>
      <Tree {...props} />
    </ReactFlowProvider>
  );
}

const nodeTypes = { person: memo(PersonCard) };

function Tree({ familyId, people, rels, meId, highlightId, rootId, focusId }: Props) {
  const router = useRouter();
  const t = useTranslations("tree");
  const flow = useReactFlow();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const graph = useMemo(
    () =>
      new FamilyGraph(
        people.map((p) => p.id),
        rels,
      ),
    [people, rels],
  );

  const toggle = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const { nodes, lines, height } = useMemo(() => {
    const { visible, core } = visiblePeople(graph, rootId, expanded);
    const layout = layoutTree({
      graph,
      visible,
      root: rootId,
      gender: (id) => byId.get(id)?.gender ?? null,
      order: (id) => byId.get(id)?.order ?? "",
    });
    const nodes: PersonNode[] = layout.nodes.map((n) => ({
      id: n.id,
      type: "person",
      position: { x: n.x, y: n.y },
      draggable: false,
      selectable: false,
      data: {
        ...byId.get(n.id)!,
        isMe: n.id === highlightId,
        isRoot: n.id === rootId,
        expanded: expanded.has(n.id),
        expandable: !core.has(n.id) && hasHiddenFamily(graph, n.id, visible),
        onToggle: toggle,
      },
    }));
    const height = Math.max(0, ...layout.nodes.map((n) => n.y)) + NODE_H;
    return { nodes, lines: layout.lines, height };
  }, [graph, rootId, expanded, byId, highlightId, toggle]);

  const onInit = useCallback(
    (instance: ReactFlowInstance<PersonNode>) => {
      const target = (focusId && nodes.find((n) => n.id === focusId)) || nodes.find((n) => n.id === rootId);
      if (nodes.length === 1) {
        // Leave room for the "Let's grow your tree" card at the bottom.
        const n = nodes[0];
        instance.setCenter(n.position.x + NODE_W / 2, n.position.y + NODE_H / 2 + 140, { zoom: 1 });
      } else if (nodes.length <= 6 || !target) {
        instance.fitView({ padding: 0.2, maxZoom: 1.1 });
      } else {
        instance.setCenter(target.position.x + NODE_W / 2, target.position.y + NODE_H / 2, { zoom: 0.85 });
      }
    },
    [nodes, focusId, rootId],
  );

  const centerOn = (id: string | null) => {
    const n = id && nodes.find((x) => x.id === id);
    if (n) flow.setCenter(n.position.x + NODE_W / 2, n.position.y + NODE_H / 2, { zoom: 0.9, duration: 400 });
  };

  return (
    <div className="relative size-full">
      <ReactFlow<PersonNode>
        nodes={nodes}
        edges={[]}
        nodeTypes={nodeTypes}
        // The site has no dark theme, so keep the canvas light even when the
        // phone is in dark mode (otherwise React Flow paints it near-black).
        forceColorMode="light"
        onInit={onInit}
        onNodeClick={(_, node) => router.push(`/f/${familyId}/p/${node.id}`)}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnDoubleClick={false}
        minZoom={0.2}
        maxZoom={1.6}
        translateExtent={[
          [-2000, -2000],
          [Infinity, height + 2000],
        ]}
      >
        {/* Warm cream "paper" with a faint dot grid, like the landing page. */}
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.6} color="#e2d6c3" bgColor="#fbf7f0" />
        <ViewportPortal>
          <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1" aria-hidden>
            {lines.map((l, i) => (
              <path
                key={i}
                d={l.d}
                fill="none"
                stroke="#b9ab97"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeDasharray={l.dashed ? "6 6" : undefined}
              />
            ))}
          </svg>
        </ViewportPortal>
      </ReactFlow>

      <div className="absolute right-3 bottom-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-2">
        <MapButton label={t("zoomIn")} onClick={() => flow.zoomIn({ duration: 200 })}>
          +
        </MapButton>
        <MapButton label={t("zoomOut")} onClick={() => flow.zoomOut({ duration: 200 })}>
          −
        </MapButton>
        <MapButton label={t("showAll")} onClick={() => flow.fitView({ padding: 0.15, duration: 400 })}>
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
            <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </MapButton>
      </div>
      {meId && (
        <button
          type="button"
          onClick={() => centerOn(meId)}
          className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-3 min-h-12 rounded-full bg-white px-5 font-semibold text-leaf shadow-md ring-1 ring-sand"
        >
          {t("findMe")}
        </button>
      )}
    </div>
  );
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-12 place-items-center rounded-full bg-white text-2xl font-semibold text-ink shadow-md ring-1 ring-sand active:scale-95"
    >
      {children}
    </button>
  );
}

function PersonCard({ data }: NodeProps<PersonNode>) {
  const t = useTranslations("tree");
  const ring = data.isMe ? "ring-4 ring-leaf" : data.deceased ? "ring-2 ring-muted/40" : "ring-2 ring-sand";
  const tint = data.gender === "female" ? "bg-[#f7e7e1]" : data.gender === "male" ? "bg-[#e1ecf2]" : "bg-sand";
  return (
    <div
      className={`relative flex cursor-pointer flex-col items-center rounded-3xl bg-white px-1.5 pt-2 pb-2 text-center shadow-sm ${ring} ${
        data.deceased ? "bg-[#f6f3ee]" : ""
      }`}
      style={{ width: NODE_W, height: NODE_H }}
    >
      <div
        className={`grid size-[68px] shrink-0 place-items-center overflow-hidden rounded-full text-2xl font-bold text-ink/70 ${tint} ${
          data.deceased ? "grayscale" : ""
        }`}
        style={{ marginTop: PHOTO_Y - 34 - 8 }}
      >
        {data.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.thumb} alt="" className="size-full object-cover" loading="lazy" draggable={false} />
        ) : (
          data.initials
        )}
      </div>
      <div
        className={`mt-1.5 w-full text-[15px] leading-tight font-bold break-words ${data.lastName ? "line-clamp-1" : "line-clamp-2"}`}
      >
        {data.firstName}
      </div>
      {data.lastName && <div className="line-clamp-1 w-full text-[13px] leading-tight text-muted">{data.lastName}</div>}
      {data.years && <div className="mt-auto text-[12px] text-muted tabular-nums">{data.years}</div>}
      {data.isMe && (
        <span className="absolute -top-3 rounded-full bg-leaf px-2.5 py-0.5 text-[11px] font-bold text-white">
          {t("me")}
        </span>
      )}
      {(data.expandable || data.expanded) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            data.onToggle(data.id);
          }}
          className="nodrag nopan absolute -top-4 right-1 left-1 min-h-8 rounded-full bg-clay px-2 text-[12px] leading-8 font-bold text-white shadow"
        >
          {data.expanded ? `− ${t("hideFamily")}` : `+ ${t("showFamily")}`}
        </button>
      )}
    </div>
  );
}
