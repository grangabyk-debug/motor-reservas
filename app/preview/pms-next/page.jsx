import {redirect} from "next/navigation"

// Historical marketing experiment: retain the URL, not the obsolete plans or fake PMS.
export const metadata={robots:{index:false,follow:false}}
export default function LegacyCommercialPreview(){redirect("/")}
