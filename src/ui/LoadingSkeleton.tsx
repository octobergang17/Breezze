import type { ReactNode } from "react";

function Placeholder({label,className="",children}:{label:string;className?:string;children:ReactNode}) {
  return <div role="status" aria-label={label} className={"loading-placeholder "+className}>
    <div aria-hidden="true">{children}</div>
  </div>;
}

function Cards({circular=false,count=6}:{circular?:boolean;count?:number}) {
  return Array.from({length:count},(_,index)=><div className="placeholder-card" key={index}>
    <div className={"skeleton placeholder-cover"+(circular?" circular":"")}/>
    <div className="skeleton skeleton-line"/>
    <div className="skeleton skeleton-line short"/>
  </div>);
}

export function LoadingShelves({label="Loading songs",count=2}:{label?:string;count?:number}) {
  return <Placeholder label={label} className="placeholder-shelves">
    {Array.from({length:count},(_,index)=><div key={index} className="skeleton-shelf">
      <div className="skeleton skeleton-title"/>
      <div className="skeleton-row"><Cards count={5}/></div>
    </div>)}
  </Placeholder>;
}

export function LoadingCards({label,circular=false}:{label:string;circular?:boolean}) {
  return <Placeholder label={label}>
    <div className="catalog-grid"><Cards circular={circular}/></div>
  </Placeholder>;
}

export function LoadingRows({label,count=5}:{label:string;count?:number}) {
  return <Placeholder label={label}>
    {Array.from({length:count},(_,index)=><div className="placeholder-track" key={index}>
      <div className="skeleton placeholder-thumb"/>
      <div className="placeholder-text"><div className="skeleton skeleton-line"/>
        <div className="skeleton skeleton-line short"/></div>
    </div>)}
  </Placeholder>;
}

export function LoadingDetail({label,circular=false}:{label:string;circular?:boolean}) {
  return <div className="placeholder-detail">
    <Placeholder label={label}>
      <div className="detail-hero">
        <div className={"skeleton detail-art"+(circular?" circular":"")}/>
        <div className="placeholder-detail-text">
          <div className="skeleton skeleton-line short"/>
          <div className="skeleton skeleton-title"/>
          <div className="skeleton placeholder-action"/>
        </div>
      </div>
      <div className="skeleton skeleton-title"/>
      <div className="skeleton-row"><Cards count={5}/></div>
    </Placeholder>
  </div>;
}

export function LoadingSample() {
  return <Placeholder label="Finding videos" className="placeholder-sample">
    <div className="skeleton placeholder-video"/>
    <div className="skeleton skeleton-title"/>
    <div className="skeleton skeleton-line short"/>
  </Placeholder>;
}
