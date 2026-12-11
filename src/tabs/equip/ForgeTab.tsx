import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { Gate, useItemId, useRelated, useTabEnv } from "../shared/rule-data";
import { ForgeSim } from "./ForgeSim";
import { RecipeCards } from "./RecipeCards";
import { RefiningRows, useRefiningChain } from "./growth";
import { StageDetails } from "./StageDetails";
import { SubEntry, useSubPage } from "./sub-pages";

type Links = RuleRows["itemGrowthLinks"];

/** 奈落燃练：燃练线和普通强化线不相连，单独列。 */
function Refining({ id }: { id: number }) {
  const { manifest } = useTabEnv();
  const chain = useRefiningChain(id, manifest);
  return (
    <Gate result={chain} what="燃练方案">
      {(line) => (line.stages.length === 0 ? null : <RefiningRows options={line.stages[0].options} />)}
    </Gate>
  );
}

function ForgeBody({ id, links }: { id: number; links: Links }) {
  const sub = useSubPage();
  const strengthen = links.routes.filter((route) => route.kind === "strengthen");
  const hasRefining = links.refiningRecipeIds.length > 0;
  if (sub === "stages") return <StageDetails id={id} />;
  if (sub === "sim") return <ForgeSim id={id} links={links} />;
  // 本件同时有强化和升阶两条路线时，试算先替玩家选好强化的那一条；升阶标签里的入口选升阶。
  const first = strengthen[0];
  const entries = (
    <nav className="sub-entries" aria-label="强化">
      {strengthen.length > 0 && (
        <SubEntry sub="stages" testId="entry-stages">
          各级详情
        </SubEntry>
      )}
      <SubEntry
        sub="sim"
        testId="entry-sim"
        patch={first && links.routes.length > strengthen.length ? { "forge-plan": String(first.recipeId) } : {}}
      >
        试算
      </SubEntry>
    </nav>
  );
  return (
    <>
      {strengthen.length > 0 ? <RecipeCards routes={strengthen} actions={entries} /> : entries}
      {hasRefining && <Refining id={id} />}
    </>
  );
}

/**
 * 强化（评审第十六节）：标题只写目标道具全名（20px），「各级详情 →」「试算 →」是标题行右边的描边胶囊
 * （手机在标题下、配方块上），下面是配方块。两个子页写进网址（`sub`），后退回到原处。燃练另成一块。
 */
export function ForgeTab() {
  const id = useItemId();
  const links = useRelated("itemGrowthLinks", id);
  return (
    <Gate result={links} what="本件的强化路线">
      {(row) => <ForgeBody key={id} id={id} links={row} />}
    </Gate>
  );
}
