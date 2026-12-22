import { Suspense } from "react"
import { EditionSkeleton } from "@/components/edition-skeleton"
import { Paper } from "@/components/paper"
import { getEdition } from "@/lib/edition"

async function LiveEdition() {
  const edition = await getEdition()
  return <Paper edition={edition} />
}

export default function Page() {
  return (
    <Suspense fallback={<EditionSkeleton />}>
      <LiveEdition />
    </Suspense>
  )
}
