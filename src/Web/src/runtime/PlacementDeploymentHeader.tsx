import { useEffect, useRef } from 'react'
import { EntityIcon } from '../design/Primitives'

export function PlacementDeploymentHeader({ title, name, step, recordId }: {
  title: string; name?: string; step: 'inputs' | 'review' | 'receipt' | 'history'; recordId?: string
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [step, recordId])
  return <header className="placement-deployment-header">
    <EntityIcon kind="deployment" size={32}/>
    <div>
      <h1 ref={heading} tabIndex={-1}>{title}</h1>
      {name && <p>{name}</p>}
    </div>
  </header>
}
