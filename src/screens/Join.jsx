import { Link } from 'react-router'
import { Page, Header, Main, Notice, QuietButton, Footer } from '../components/ui'

// Placeholder: the "Tap to find your name" screen comes next.
export default function Join() {
  return (
    <Page>
      <Header title="Which one are you?" pill="No signup" />
      <Main className="flex flex-col gap-4">
        <Notice title="Almost ready">
          Picking your name from the trip is coming in the next update. Ask the friend who sent this link to
          check back soon.
        </Notice>
        <QuietButton as={Link} to="/">
          Go to my trips
        </QuietButton>
      </Main>
      <Footer>Works in your browser. Nothing to install.</Footer>
    </Page>
  )
}
