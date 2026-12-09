// app/src/title3d.js
// Title-screen 3D backdrop: the original's title hero shot as a static scene.
//
// A night train yard from a low camera: the graffiti-covered car fills the frame behind Jake,
// the next wagon sits on the right, and Jake stands on his duffel bag spraying the wall.
//
// Usage (main.js, title state):
//   const t3d = await createTitle3D({ assets, renderer })
//   // hide the gameplay scene, then each frame while the title is up:
//   t3d.update(dt); renderer.render(t3d.scene, t3d.camera)
//   // on resize: t3d.resize(w, h)
import * as THREE from 'three'
import { loadPK, buildPK, buildClips } from './pk.js'
import { tex, texReady, makeCharacter, SCALE } from './assets.js'
import clipTable from './clips.json'

const BASE = './game/'

// real-assets/assets/game-basic/train_start_graffiti_rails.webp - the title wall's graffiti sheet.
// It is not part of app/public/game (and this module may not add files there), so it is embedded.
const GRAFFITI_B64 = 'UklGRsYdAABXRUJQVlA4ILodAAAQ/QCdASoAAgACPp1In0yuKaclo1CqoLATiWdu57dOGhmbW0reu9M3EdddJCBLGLA24rxUD/HSzz7F7j9fvXm4be2V2zzfAbjEF/nP/70rqDZTPHcpnjuUzx3KZ47lM8d3qc6M+ZqToz5mpOjPmak4IAKNfNIv26s89KO7WmH7dWescZMpnjuUzx3Ia8Qg26WZNSQsXdd4Z5TaZcI5sCWaDP5rWUEoDu7OsoI++fSL3c74ynh1Ews309zNcmGqXfF1MHF8P1KO4NhwDON47kUBglIXbPczXKHwOxuUzy7J9n21AFdeli0mBGjnthxgNamtANPqDGblsijExwRetPqv8+33If/1p4HlqhYamcZyEHzuzpy0GpBG5+im8G5W3XvjvKFRbS3p4POupRJK4x8wNBtonYDb/hqtCVA6h1N6Bl8zqeX32GLSm7CRCKsJArGJOT4V2oY1UB+sCFKvp7goKgmh5DTTh/Vso/2X9sk7CBiH9toIzvFh1um/wk/gNZr/zq4lY9Npo8tWxfFlpJCh9bA0ZMkKPd1Ne48G1iATZ2gvDa2DjBGDf3899vqNuaOghN+Kb///+6/uo20EbMtLmLa7iwDobSbxzQ7WVKMCM/e1GVkbX6nOlsRs8M2ze5IMKfCTHgRv46t5mqBzVqSrNkmvUel4sy1KPhZc8xQSPvyhQnM2omw65HerVisfa7jIgEHqmYkvS1p/p/JFmH3/2K5/8kQGJaARVAnpo/DmwXbQVyJeDPoKAjP3tRpKJgPdx1t88O/tfIt67k//+dR2qbePebqJta1Lv+Pou78QT8aGuMZ95hy2g7H6zlLEmchm//u9BigQHygNKLfCFYm28yV9asX6CnSW5UrIov81WO5tnTFYpB2cPCHxbHGsjjkFToteaWvDfSwofe5PtcESITR3jjbj2pwhzMQz3ltE1rsy8Ct/udJi85f5wTgZSwMGD55DmpvEybwvW1YsKIwijQZyxS5UvHMW4MdG4vue+msAnbFdCg7iS/x0hstx4m/6JRJ7Kpq8p9gOOpWIHVA3hrLDKItS2L/MJbFH9Kt8iHpZ33J8WZKUzkjy1cfQJ+5YOf8Tt0DkKFZVB3f/vkPvZ98FwrSSQNrrR7dAFGRPHwI718fKyeeG4TeSerG7s2GVK9D8qad6GG5VOWHPoIXLl7X8ygP8U8K697hzmWjDiA1OGtX0V8/KjZ6xMse5vB0uD50Acfl6V+tlWdNz7g31Ipim7+d4B1l7b9ZGe9oRbhsURN+w+qi2DTxZHnfv1Xw7PB+ZGLi5P/ayvsdeKpVznN25kIEI6/E7ePc1KGljePnV9uLTo4Pnl8VAbf74YYT/VWZyCLtfO//0M8/8nNQhY8uv/2IL1qz5mTGEqD6odPIg0oi69rt7gJaef/BVgAwtty3HShD7+RpyPm0qGX8pw1p5IaL9bA2AZripdU6v5HYpVPieHzwkuQHN9sGVLQec/o1twBmA89IWa0ZIs42H5w9r7SHbPZtKixIzYuMKYGMjoTFCsFnHdwn5LpO3S2f0g99wITxMlfwi16QA7Pto/bZG1C8BmWxDIQEDvq9tpLOHV+3cZU36pN7OHtz7TmHUcAwzoMswNwJjF5RRqhhMI6BaXVvZN3Sj6qqwEk7b5a/eSNtOvQ64hih2EEf24Zj771Yn3AAXywVPBlYNyNwae9lxRa1Xbo3PwpXrJwLfjJSUMcge/koeKPB87rLr/tMQ75RVmyFqyJGWnonaFMtQkaT09mvIU1omrEOjpq6CI97Y8+6lTou+TdeCVZ+Zaohv4k4U1uUsne42tc+vLhy/NAmm9lfhhDtCLmXyiF3ivPySweg/x4tmj/Odr+82lFOF+YQuG3va5GXxJ14AnUwN+efkyRDXJIQt4LcK3k2LCbkxnaU/LQEMbbwXb0p0PyI2TDCODUd5Am2rwzpzSvqHQcte5ZbF2IF3GDQ8bHsXhoEHcTnhWnF6wE5vtUOWqSlApF5Atu+fDOZCQUGdgsETbvDNo9P4W6esW/82olzr3+xKnE6D7gqne4ad7oNwFNqFZq62vF+mo7kdyh9gDPxhaOCpJ7dwEeEuv3Wc7BkauZVq1kbQwbplnMmugE2PmaAJ3E+gLNyHlxvl+jJ/z5PrTfVPegpKfAhe2HoB+E8A7HIa/1tbfZmMnfRFUAj6qxRbmBaLE/NkMpXjSI3g4tShjQHdAc0OazEbwpqWUEoDu7OsoJRjCUI5sEhrlD4HrOyZvp7ma5Q+B2NymeO5TPHcpnjuUzx3KZ47lM8dymeO5TPHcpnjuUzx3KZ47lM8dymeO5TPHcpnjuUzx3Gh640Bp3pNa/v9MEeykbZORoh9eRu0OBojywBtQQKM9zNcofA7G5TPHcemzSdZRnlqNSmVeGwvX717lXEGfXRhXdnpqrpWsblM8dymeO5TPHZOXaEnsO3KQRbx/R4DyGNjNrnSM7EdWb3Hj6rr/236jBgy8yUPgdjcpnjuUzx3KIkwukb985AH2MsT6OEkUetRpiaGNYaCM7G5TPHcpnjuUyjj+/QxFvlRnl1IkLpa4Cqas48wxmsblM8dymeO5TPGxvxV5mL7xd/HZiSryjxqAKYzWNymeO5TPHZicP6zagMerMGz3+6mJkr8yBhL+8vTwenabHKYOvgdjcpnjuUzx3K3b7HDzGginrPs79mF7a5tWP5wZmZZ+My/T3M1yh8DsblFgAD+4Yq/yOn7THH+L+BEgP9SAAAALOCv3uWZvWLZfl0VyFeaELTuQrzQhadx/Chn3YobIkjr7rUq3o+l0S+c4ewUrmyZPZMu8M1lEbIAAACc9+Yd0gziMuBzr51pzlEYx6FGM87EahVqN1LadaBmJtxycgoXUO45OdeuZlRw30b5eiCJGfTFwmEvj0nWGxoPZKAAANpV0/0NolOCwgbvZmwS4juJxyGwidU9gzvvqJ9BRv+jQP/75Gv/QTJ+tr6M2cKOhTDHoQwlATxjyYALtoOQAAAAkwR1sXh6y/uCtSg0db5zLWEHP35OPLJ2zZjGLB2XEfeBHakk0YEKPSJqFOpBGcsW/tnIF0hLMGsm3LHFC3h9g1WzEYcCsYgf6vSGr0TCR+r0nWx4gAgPJAJ7YHs0i8p1hV03aezcrmnpbRe5j4ombdbYiBXXqQd9qL5ZZhRCKxXeklqv8f75bBdda4xRdDI1nlw+++6ykH0Yrq005rW8m3woJg8eaxmGOsyVx2bG8Ptflk8yR+D5rXQZ+TUTkihO8S51BV3pmn6tqY3yOoHMd9fZ9POEVkzT7SHSrj7XWnlNPIXD6joEeiL+7d+WYpmt1aaT0DQ0xiO6f9rR3478C3JpumidB9qXMZLbrEOjhu9DAztSF+HzV2rpI2WYzH97p2H1ujNuy5RPci+x0+SkoiWZI7wS90YOzi3LIDBWCTcRmgwcxuH7pu4kv201zocAAlTL3TlwZk7ih+gr+FUbiELVFKTG+zJlrrh4UID75EBlcInPjrJAk9EyNDIcG/HOocDepLhtePkiTFcdHnoswUVti5biYlh+f1dWNoJrjBJSTftT5mIp1mwAmtR7WVT5PxGw+3URQk8Q0qnOhY5mRA2jrrwmipaGQ4YKZN2rbibCxqKkdClsjllA8PGmc2mxju2R8xU71Idw1YDdTnRJ/4lW/IeYBtPtEoec1gwmNq9u7MvauDWaBcC1+diaSOzh6GY8dztTDdSCOqhCTg0dFFPSysi+L9W6dvEI2cJhCiadW8pB4vfZcVwwzNYU64EgsJREq1yvolL98mB2cKC/pHv9BltdINM2EDhOCPiWl7AwyQlgNZAbNNIpO+xx3nxG86m7xdq1oZouGda2MA5GGS1mri4zYLRR6jbhezfy2N6Rehh5AosrMv5aA67mpbO+oPrUbGb0WTxaXQeI2DlC1QMIGQ6RLTnJn/pAUgOsu/5qF8dgnHVcFAO30XSVcSKf2nE4qqS5VEaDON3LhPfsoMEAO0v1qS+RMKw5+yBsN6DM5zetN9iDmMASTqWPnys2EaEiDay9Xx+7bhXSi4Oj1o5KppossCPICp9N/cSGSm7m0csiCEaXpZY6oddmdz+sCy3MbzP9B6m2Y/kISARY6fSpIZFRRg5aY5472dCTFQAdQ6iyEGH/vyGNefufzvMYbqfbIBenNumd1E1QzLrgNxQzQKRaVvkBOvCa0xwBfcIzl9hZzqjpMsGAFYNnZk93tKEI37A4Zhq/Yje1xFpScjqYWWvVD32LL9pZAUIvoW1lPN8Ya1UZEEA0r3mvlbNXgdz249LVobuXCqctrPzb18+LswCdI3VJf8xq9vGcAypdXk0fEhU7yRylbDrV2Www2bRTHMq51Q9YXbf8PuAAZgg1YDZlzgBr8V/VO5k9ZcNkz+yQ0/qjBVtLCkqZm+CYaLWyuneo2q5enx/p+lBlpouVkxIOm6rpLacbXp2hWlowHrBjsVQ+BXV1U19pVYZUcMjvFTcIPvJtgUAEbFktyQWqZMPZnezd0aKzXsI0bQCK8umQt0ADFMqmqObg0SKnyeLzORhb4WuiRSrpXgrswjNApPUFygNCkBLxjHX7piSxR6/0xzSXc8xtMOb5qPRCgJWo2w0zrSwsXs17YEd5oLYHQ9WLyGF7N/LY4VSdwLtoPHh3bCWC5aSg5mTUe6jmG4zHm5qrXBmna2IKtqIDZp7Tpqj6o/fHytq/TT/K4x+OHXKrsjDMxtycVidHkvMOmukbs4/alIA8CW4IWFxpd3vEoBMjNRp8UdGdJBo7OxuCpMwTM1thHCz/tVXyvuPvrNrVzNZTyavy47qZl8+DB3LK5bssulVyKpPui7lbHrWy3gOiRfnrtkIU4yEfS1+ekAL031jPbeZKUH816Iyqx5rbnDhBdLBNoHMxwaaE7ijyyAFIbcmQcbNLy/anyBjHW/Sb9o6dI/HBtMycpia+1NzTi96xf6W5ggCPKJdl8/mD9vRycaa31OL3n23dn0LdscI/kdMFwxD9wASNWT7IfUU1gNatYDqHF/if+4UWh1Tb7Tkvai3kEspIjsY+PcltArCQdUCRcvf6NH3kDxyGmlRHOSuAgKUGWMr3vpoQKx+gUdXrSQLjW6JbzLMPn9fvKDPycQXrDksUyp5uSuaLLz8APyQTLD/0aMq73nWl0HiNg5GwlX9rDJRtKQLXDOw09/MzjwBp3c44kNG9nKcvwruP592Yedy94TOghfOfW/n0ZegODirl+Z0eXLma1odR5F8wcGlRh4kmzH9yeWkh1ntvwHqM5hE/Ga5qseUcGlN17WT7ABiUYAphRik6eCQhCnDeA6bJ/nN8vpZvlrdRJIWRCjIqpcY9eEuCSKO2yq/afhbv94laTBc4lbrFqL5XoOpwe1o84RR9RxMJ2kBYYb9tFO282r5iF/Wlhu9cZweIeFkdk4AvRpN2GvszI0b0htE1pqL7aU6LQ5FHscsrPzHfXrlv1GxLxrxIU+FB0n04Vqb9jT0JukT4NyZOBxeeqxaRlKUlYNza0vWTQhR+q0uvXmvf5iIpg4XgZM8+EsZgrERuYUOz8PJ1CDMFUlz4YatdtclVLaXvNTOz9u0nf5Sdnw3WFhxONpjd7z2PlXNbCTW6VkX13VnHTN/L44FA1DSKr1EtNysRECjeI6LLRKnlGmQceqNUajBAIypmhDV7RV6wmqnc0Vg6b/+cys86FmDmQLtrUcUCdChmZ8H3aas67N6QOTQWWtWSf8Oul8cPWQy+BMRMs5WXg/frBIER9whVd6oYv/59AqOI9VMFZlSY36C2+0blEGAGkJtTYqeC0520kGp2ELkjNHNss9MCJx376gMBc9xroehP0IJvWqbDLjsMEI9Ib8A1GS4HKQ6OlqX3erTrw+hImNDFa8rr6XJqydZujbqrKMzn08tFRFW2O1qmRNDa6FAxwy1h578BcviFuBGs4OiKMj4xHh2wCGfmgJXA2MxEcwmPPCapeIC6/YtEMMMsdUDXei68Wk5rpJ1scm0V2nrHGXc3U+X4UIkN96sF9bFB2V+/lnOQmG0Pj/E28xhxE7l+IzL963OT/24jaHDUMfrcN5AaXcuj0L/ASfBH7Ke924EefhB0FOYXxulwJpqo7flA+qCYMfbRaOB+OxvBiIISLQBXUR0MLX9Si6EtyXSbuVwNuMMM9KoU5qs37KDThy6D3sAp6NnCE0oiOecZlXXO8aWZemCwv0R8CNfjMw460otc0eSOaict5O164LvJs1kEB+t2s7v0vNMalkC34d0vlF1/CXJzS+kGzJAYKndG8jaDTHQa1DDfBJ078eLWwZIJgf5UkkW7wJFZ/o2THOPo3nEpnio+LQxRyxX05qMMOiZzVLCNCrkHYgQcDcy6zxlh4jqNDkU2yMFmtg7mvt5KN6JeoRkqfpozBXLfi+O3NjqdWluJtdW4AcLVLdBOVh629X0NAEuEkJQZb3APchtQFP3oImlS0t6w4nAYWpL2rD52FHl1jm1k0K8Z0ypED6ZKUj5u8xzv5mpxNcER7qlAK3XhzKOr8LdCDNIfk1okUUr0BudjEWsgNeI0tQ4oRui2bkqn/ChsDFi9A0QH+D2r8w2dotk6aXFQgA+Bti6sBJ71SiE4exYXD3XGtKnqcWeeD3osPWReCWmyaEwfIcGpH2uGnJK1lFXlRo/MvsX+F1ktp3Aj9z0T0BS04kZZX5jMlxaccoS2zXvaw/Ri5lyEke8LYIUv3CnvLLooLQa3t6kwrrwN79cvjrzqTJWquSeMK5GvStWri4+fMrscabDE7TLky+fI1wqcE0AnSKHDEqwpwO4TQWpBwHz70tEUqmQO8ZpfMpa2oiuv0I+rqzL+KVW/55B42fsGsdOyo0TAvNqC/ej2Bzf/eqek72HMmah/KooTln3aZHpJDk0t3r92JQaDLQCt9MFvtz/2x+zPP54CfwREh0R3dGEIpUW1EcWGuahTK9nM0RT9fcikVkOmTZcyOzciGrGff8z+OKEdbh+ySzx+ZEsNrHZWsmHppnk8jRR01LTZapB0YKBKRmZkcrRTGluFXRUMfkQpHY74SfDijFwRj6cNclu3rzpFlXMktMNIU31Re9zq6e2JH/bISbh/yxkcwhMpxAHQ5N/dw9VuyrVJ/6Tygw7HTiooiAICuIERbBIS6QvK0rTlteiIhwnolMnG9fL/C6rulCuFFgQ9x81wKYJCT8av84rXbyCyjh7pxLX0dpEfzDjLjymQz7KCPi8BWxvj8HoEog24LCqsBps78p+2TYb/8XLsZYCTw674sJiIUW1ow2uVWAZVBC4L3+ztD9oYwStIQU+UqcujzNcq6sjnNzRRLvzUvWQITjEkcEAi5VAJQw90T6CiJsLx/oPW3/i9B2gca6ZPGlKVh+IJBKicFPglTOy4awJGK+Vx3nbpPfugxc+sX2EGcgDq4lJtGeD/47jil8n0A6ZR3Uy1fUxoL+zWk0KK9b9jpmHMsj3BMB48Rw1qvba6Y4gbhcWgayH+AyJKz/Ldtk5aMawrrpJctQZQFc47OClyMapx5jjDspWJoR21d6rJrqr2KUxwB2HDm9HRuDl/6+0pvyRJKNwoMGuIlGCMF4D6oD4BTbTl+NOguNahL6VEZcldKnOQN+sGjjQD9mvAWN4dSU54Tnbrrj90DAl5W/WRf6DlcsjQQJ1xPguXNSLKxdF0wKUggoZQ3YroDD5FPaLhYDDF7K4RG0xl8kbDBe/JiL5Gb/CiHGfHOxcN93HcOmkeORa4rmOj+Pk/HCwd0KVsgq5ExXmxcC4hgJDpqilkykOG/oSR5Uq0mavAAwfejs1Ng5YKlEekcU4lH+tbFSGZw8qKk7UU+8IxSbwQsn9PChwPlfIJHUJScOCEHxpY6D8Bbf3HMMt0fTwFTbz/S8RyHrmvnR9KLZvN6OjnKh2VXmb7oO7SX3kYTf1yO+il/6kS9t1B4fvP1lDc1oKOZX4JzPu/EBuXLAMJUz45vmamV0lceQA+ZIbCl5GvPxOJVXJsqP4Y9Pm5WU9PggQBzRyQ/+PzQdQ2SL3r7dspLvKte2CdkWg/2DsGxPomrbWZryx2roH/whJ0b2zcrPiWK0M8XAvS43Fsfy+Lj+2+oqZqdgcqwd5GNwCdgo9Fzu5kTxffzctj23hUrSFoQFTtuCoNHDOVfeuf9u+yM+L734ROlz+l7SuQzG3a/2BU3B8NJWIMEsbszGtw2r6Yu91CpoTqLSu4iawUVe6P26p2IMot0uwwvxdgkd26pnAaNJPxgGnqoJh7HprLprpxBHyAlcc5KFBI+v0632qHT2MsKFvO3CgckAfHSw6YbSO9XFFCArQxdYS6uWiTgTNgt4xgqNCMDoMsPVaK53+GDmdmomY6k/E6wPeGBjdE+frD+tCPI6BxTK80qH8kXKyCa+U/K8JBKBb1xFq0j6saPaNEYelHGym7RfoLgSeBtCOL9NWiGy5U3e7fNGbCliR7xHKS0V0GMXUkWaFwOSXZyvcKVFJE2j4zpQF4nsYkG3uRbMAz6Ope/gZN3Fn5dfD5YMOdhv8gzwYNuSRs5ykXh0dELm3CVlrbvzmWdYKyT5OIaIQ36QmlcB/ZNFFU8gUsnvNHrTR4ca+A4C1/rmNRK+g1fwH3v8uohRZi4wtZ13WDI/Y5x8B1taKCh4fXIwVgEMR9OFUjDJZFW3fs9m5CSO9SbkiIeHYhKXIEjszHingZ3Ro32yhUO5VkNA+eE56bY+aGeoTzZY540ZZU8n7ZADGb36PROSRyXSovkfnZsImVQNWnYpOqEQ7JWgxyArmSQGhhjEqQPNn1zK+gscl+YD5lV7d8mDYBmL/zQEzZ4d4Zy83niHxPb7ivKthHfzqVGZTDbxLZOhrsV1ntKiyNE40NeSNjphuwnyGXAPl3tM/oNIDBJgyInnWd1SFHsr5If090vSn/nuYn+6Aq9zIr3064QkroWA0Frh8AAAAAAD24AAAABPQAAAAAtJSnYw2EXAAADc8SKlPbzsJ7L7Y0eVAbeIEKlcsSpmTXIbdT7jNdQQV/ie3rfkKVO1Vy7XG0hpXgnnBaQGDGvnuV/m+NWE3vdryvgUUIX6XNKP3oPi5kLarW7sDmFh0pzLd1/Ka38/iStlx3Hke6xPm2Uvx1/p/uDlqjgpcPyQwpR5r4m8Uon5/apVjM/RZ+Xx//TuJwrcI8A8cP4qQ4lHvjgQy38dv3Nc8QPW/cMeSjElEoxjdhy2sIiBer0OpD/N+xWOfYTByGb5I8X6Mn92QQv2GmKTPQ81ni67WJ62uRg+XY/WgKQU3nSOg9o1larxFpq1axYLii6fosDxx/4MnKcC10gd9rM6eDDQ//2KVqL7NSMVT2hquWA2yAAAHEhTJPs+3/XJLnjIik/a9akBIDIBCxts5cCUyu+Su2ibfhrfT9B14R/QvYpEJPXraGWFWROJhYz3STwumHiR+YPY+rAjh5qw2Rh28oId+EBITRMoLvbHFzT4h97YdhZiu6QeqW+qSON6KPIF3RxxZ7N+d/JJDeSRGxWTYOEzXJHTgrgAAAFv2YEXENWr/mgJtF4bkbfnS6cYUlgimOu7sOBnQPQ2+WenEnzMOJA2nsB4eK6CGNL4gHX6q3DjEV7ERICukUg5M+3hLwlFcVXd/2wCfAXn99mnYM7mSOSQZwjECdwhuEV0bWOWAusXURaf6EvvkG8/xCwwQ/GwAAALniCM8LzxGWhD9m7mEV7CnnrpXWHSOoz6D9KqnAKzVTmCA2xcTAPn3yu2t9rfJQJ5JgulXiIQ5BA9R3oionPyjSp/fOTUZto+AAAAExHacX/9Sqhn0OfkgbCSKO6g8qto0uGI4cYJ8JnOlvGdHloPObuy9LppZdXVjS4XRLTCAAAYcwOA79d8GYg1AOpLUzmbtFDfkh/LJ2DS1pUsWAHRBvbLlFthyb/Ys616sbwLdh+8CjsAAAAKW/JYmSONxCdg9Xc4dCpHnJ7gLtnIgGWtPLKvw8XtVDNZXGjTKhyQAD6rIj/a7PKjdtpWHCT35uNvzNC9qHxV/8ULfvJqdTckWXkDcnPfwAAAAHrIolNFawZlgra1aBhJHGLTppQyRA4KMhVDHdTDB0V73zGbRnqaC82tQCzkqPvJkHO2Ln5QYBV7IxPxcxQMyWeeF0HztHjZWXgLMiD0DzgbE6+CTlP5L2BAAAAAAAAA=='

// Everything below is in world units unless a comment says "pack". The packs are in the
// original's Unity units; the title yard is drawn a little larger than the gameplay street
// (yardScale) because the original's title car is longer than the one in trains-idle.pk and the
// wall has to fill the frame behind a 2.5-unit Jake.
const DEFAULTS = {
  yardScale: 1.18,
  sky: 0x2e2460,
  fog: 0x6361ca,
  ground: 0x6e437a,
  fov: 40,
  // camera: yaw is measured from the wall's normal (+x) towards +z, pitch is negative = looking down.
  // Fitted to refs/orig/01-title.jpg: the wall's top / bottom edges converge at (2726, 250) px, the
  // wall's right end is at x = 930 px and the horizon is 110 px above the frame centre.
  cam: { x: -13.52, y: 3.72, z: -0.16, yawDeg: 19.94, pitchDeg: -6.35 },
  // the environment pack has a facade pillar on the camera's side of the street; drop every
  // triangle nearer than this (pack units) so only the far side of the street is left
  envMinX: 30,
  envShiftX: 0,
  // the wall quad of trains-idle.pk (pack units); extend > 0 lengthens it towards -z (the frame
  // already sees past the pack's wall, so it is off by default)
  wall: { x: -9.4, y0: 4.2, y1: 23.8, z0: -23.5, z1: 30.2, u0: -0.316, u1: 0.918, extend: 0 },
  // the "LAS VEGAS" decal: scale about its centre, and the 180 degree turn its UVs need
  decal: { scale: 0.64, flip: true, dx: 0, dy: 2.4, dz: 0.4 },
  // Jake (2.5 units tall at scale 1, feet on the bag) and the bag he stands on.
  // scale: the reference shows him ~210 px tall in a 720 px frame, i.e. a little under the wall's
  // half height; tint: night grade on his unlit atlas (the packs' character materials are unlit)
  // headYawDeg: extra yaw of Head_jnt about the character's up axis (positive = towards the
  // wall's left end / the camera's left), applied after the mixer so the face reads in profile
  jake: { x: -4.05, y: 0.42, z: 3.59, rotYDeg: 55, scale: 1.25, tint: [0.84, 0.82, 0.94], headYawDeg: 42, headYawWindow: [14.5, 17.5] },
  bag: { x: -4.3, y: 0.12, z: 3.76, rotYDeg: -20, scale: 0.38 },
  // spray can in the hand: bone name, then offsets (world units) and euler angles (degrees, yard
  // frame) of the can around the hand; scale 1 = a 0.42 unit can
  grip: { bone: 'L_Hand_jnt', pos: [0, 0, 0], rotDeg: [0, 0, -18], scale: 1.19, lift: -0.02 },
  clipRate: 0.6,
  // the clip starts on the spraying pose of the reference (seconds into paintIdle)
  clipStart: 16,
}

const UNIT0 = SCALE.scenery                   // world units per pack unit for the yard (0.215)

// shallow-deep merge of a tuning override into the defaults
function mergeCfg(base, over) {
  if (!over) return base
  const out = Array.isArray(base) ? base.slice() : { ...base }
  for (const k of Object.keys(over)) {
    const v = over[k]
    if (v === undefined || v === null || Number.isNaN(v)) continue
    out[k] = (v && typeof v === 'object' && base[k] && typeof base[k] === 'object')
      ? mergeCfg(base[k], v) : v
  }
  return out
}

function graffitiTexture() {
  const t = new THREE.TextureLoader().load('data:image/webp;base64,' + GRAFFITI_B64)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping          // the wall's u range runs from -0.316 to 0.918
  t.wrapT = THREE.ClampToEdgeWrapping
  t.flipY = false                         // same convention as trains-tex@2x.png
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

function blobTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64)
  grd.addColorStop(0, 'rgba(18,10,40,0.75)')
  grd.addColorStop(0.55, 'rgba(18,10,40,0.42)')
  grd.addColorStop(1, 'rgba(18,10,40,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// Copy the wall quad's triangles, pushing the left-hand vertices further along -z and shifting
// their u by the same amount, so the graffiti sheet keeps tiling across the longer wall.
function extendWall(mesh, wall) {
  const geo = mesh.geometry
  const pos = geo.attributes.position, uv = geo.attributes.uv
  const idx = geo.index ? geo.index.array : null
  const nTri = idx ? idx.length / 3 : pos.count / 3
  const zMid = (wall.z0 + wall.z1) / 2
  const uPerZ = (wall.u1 - wall.u0) / (wall.z1 - wall.z0)
  const isWall = i => {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    return Math.abs(x - wall.x) < 0.3 && y > wall.y0 - 0.5 && y < wall.y1 + 0.5 && z > wall.z0 - 0.5 && z < wall.z1 + 0.5
  }
  const P = [], U = []
  for (let t = 0; t < nTri; t++) {
    const tri = [0, 1, 2].map(k => (idx ? idx[t * 3 + k] : t * 3 + k))
    if (!tri.every(isWall)) continue
    for (const i of tri) {
      let z = pos.getZ(i), u = uv.getX(i)
      if (z < zMid) { z -= wall.extend; u -= wall.extend * uPerZ }
      P.push(pos.getX(i), pos.getY(i), z)
      U.push(u, uv.getY(i))
    }
  }
  if (!P.length) { console.warn('[title3d] wall quad not found, no extension added'); return null }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2))
  g.computeBoundingSphere()
  const ext = new THREE.Mesh(g, mesh.material)
  ext.name = 'wall_extension'
  mesh.parent.add(ext)
  return ext
}

// Drop every triangle of a mesh whose centroid is nearer than minX (pack units).
function cullNear(mesh, minX) {
  const geo = mesh.geometry
  const pos = geo.attributes.position
  let idx = geo.index ? geo.index.array : null
  if (!idx) {
    idx = new Uint32Array(pos.count)
    for (let i = 0; i < pos.count; i++) idx[i] = i
  }
  const keep = []
  for (let t = 0; t < idx.length; t += 3) {
    const cx = (pos.getX(idx[t]) + pos.getX(idx[t + 1]) + pos.getX(idx[t + 2])) / 3
    if (cx >= minX) keep.push(idx[t], idx[t + 1], idx[t + 2])
  }
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1))
  geo.clearGroups()
  return idx.length / 3 - keep.length / 3
}

export async function createTitle3D({ assets, renderer, decal = true, cfg: over } = {}) {
  if (!assets) throw new Error('createTitle3D: assets is required')
  const CFG = mergeCfg(DEFAULTS, over)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(CFG.sky)
  scene.fog = new THREE.Fog(CFG.fog, 110, 420)
  const camera = new THREE.PerspectiveCamera(CFG.fov, 16 / 9, 0.1, 600)
  {
    const { x, y, z, yawDeg, pitchDeg } = CFG.cam
    const yaw = THREE.MathUtils.degToRad(yawDeg), pitch = THREE.MathUtils.degToRad(pitchDeg)
    camera.position.set(x, y, z)
    camera.lookAt(x + Math.cos(pitch) * Math.cos(yaw), y + Math.sin(pitch), z + Math.cos(pitch) * Math.sin(yaw))
  }
  // the gameplay scene carries the same lights; the packs are unlit, so they only matter for ?lit=1
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7aaa, 1.45))
  const sun = new THREE.DirectionalLight(0xffffff, 1.1)
  sun.position.set(20, 120, 90)
  scene.add(sun)
  scene.add(new THREE.AmbientLight(0xffffff, 0.75))

  const owned = []                                    // textures / geometries this module created
  await texReady(['train-start@2x.png'])
  const [trainPk, envPk, propsPk, idlePk] = await Promise.all([
    loadPK(BASE + 'trains-idle.pk'), loadPK(BASE + 'environment-idle.pk'),
    loadPK(BASE + 'props-start.pk'), loadPK(BASE + 'idle.pk'),
  ])
  const graffiti = graffitiTexture()
  owned.push(graffiti)

  // ---- yard: the parked train, the far side of the street, the ground plate -------------------
  const yard = new THREE.Group()
  yard.scale.setScalar(UNIT0 * CFG.yardScale)
  scene.add(yard)

  const train = buildPK(trainPk, {
    resolveTexture: m => (/Train_Start/.test(m.name || '') ? tex('train-start@2x.png') : graffiti),
  })
  yard.add(train.root)
  const info = { nodes: [], envNodes: [], envCulled: 0 }
  train.root.traverse(o => { if (o.isMesh) info.nodes.push(o.name) })
  // the "LAS VEGAS" decal is an alpha sheet on a thin quad in front of the wall. In the pack its
  // UVs run the other way round to the reference (the original scales it up as well), so it is
  // turned 180 degrees and scaled about its own centre here.
  let decalMesh = null
  train.root.traverse(o => {
    const mat = o.material
    if (!o.isMesh || !mat || !/Train_Start/.test(mat.name || '')) return
    o.name = 'title_decal'
    o.visible = decal
    mat.transparent = true
    mat.alphaTest = 0.02
    mat.depthWrite = false
    mat.polygonOffset = true
    mat.polygonOffsetFactor = -2
    mat.polygonOffsetUnits = -2
    if (CFG.decal.flip) {
      const t = mat.map.clone()
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      // Only v needs turning round: with repeat (-1,-1) the sheet came out mirrored left-to-right
      // (the pack quad's u already runs the right way, the image is just upside down in v).
      t.repeat.set(1, -1)
      t.offset.set(0, 1)
      t.needsUpdate = true
      mat.map = t
      owned.push(t)
    }
    decalMesh = o
  })
  if (decalMesh) {
    const g = decalMesh.geometry
    g.computeBoundingBox()
    const c = g.boundingBox.getCenter(new THREE.Vector3())
    const m = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)
      .multiply(new THREE.Matrix4().makeScale(CFG.decal.scale, CFG.decal.scale, 1))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x + CFG.decal.dx, -c.y + CFG.decal.dy, -c.z + CFG.decal.dz))
    g.applyMatrix4(m)
    info.decal = { w: +(g.boundingBox.max.z - g.boundingBox.min.z).toFixed(2), h: +(g.boundingBox.max.y - g.boundingBox.min.y).toFixed(2) }
  }
  let wallMesh = null
  train.root.traverse(o => {
    if (o.isMesh && o.material && /^train_start___/.test(o.material.name || '')) wallMesh = o
  })
  if (wallMesh && CFG.wall.extend > 0) {
    const ext = extendWall(wallMesh, CFG.wall)
    if (ext) info.wallExtended = CFG.wall.extend
    // the car ends where the pack's wall ends; the extension needs the dark underframe below it
    const z0 = CFG.wall.z0 - CFG.wall.extend, z1 = CFG.wall.z0
    const under = new THREE.Mesh(
      new THREE.PlaneGeometry(z1 - z0, CFG.wall.y0 - 0.4),
      new THREE.MeshBasicMaterial({ color: 0x1b1640 }),
    )
    under.name = 'wall_underframe'
    under.rotation.y = -Math.PI / 2
    under.position.set(CFG.wall.x, (CFG.wall.y0 + 0.4) / 2, (z0 + z1) / 2)
    yard.add(under)
    owned.push(under.geometry, under.material)
  }

  const env = buildPK(envPk, { resolveTexture: () => tex('environment-tex@2x.png') })
  env.root.position.x = CFG.envShiftX
  env.root.traverse(o => {
    if (!o.isMesh) return
    info.envNodes.push(o.name)
    if (/^med_02_left\.001/.test(o.name)) info.envCulled += cullNear(o, CFG.envMinX)
  })
  yard.add(env.root)

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400),
    new THREE.MeshBasicMaterial({ color: CFG.ground }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.02
  scene.add(ground)
  owned.push(ground.geometry, ground.material)

  // ---- props: the duffel bag full of cans, and the can in Jake's hand --------------------------
  const props = buildPK(propsPk, { resolveTexture: () => tex('props-tex@2x.png') })
  const bagGroup = new THREE.Group()
  bagGroup.position.set(CFG.bag.x, CFG.bag.y, CFG.bag.z)
  bagGroup.rotation.y = THREE.MathUtils.degToRad(CFG.bag.rotYDeg)
  bagGroup.scale.setScalar(CFG.bag.scale)
  scene.add(bagGroup)
  let canNode = null
  props.root.traverse(o => {
    if (o.name === 'sprayCan' && !o.isMesh) { canNode = o; o.visible = false }
    if (/shadowPlane/i.test(o.name)) o.visible = false      // samples the boombox art, opaque
  })
  bagGroup.add(props.root)
  const shadowTex = blobTexture()
  owned.push(shadowTex)
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(CFG.bag.x, CFG.bag.y + 0.01, CFG.bag.z)
  shadow.scale.set(2.6, 3.4, 1)
  shadow.renderOrder = 1
  scene.add(shadow)
  owned.push(shadow.geometry, shadow.material)

  // ---- Jake: his own build of the avatar pack, posed by the paintIdle clip --------------------
  const myChar = buildPK(assets.avatarPk, {
    resolveTexture: m => (m.name === 'jake_outfit1_shader' ? tex('jake-tex-1@2x.png')
      : m.name === 'jake_outfit2_shader' ? tex('jake-tex-2@2x.png')
      : tex('jake-tex@2x.png')),
  })
  const table = clipTable['props-start']
  const boneSet = new Set(myChar.skeletons[0]?.bones || [])
  const rootBone = (myChar.skeletons[0]?.bones || []).find(b => !b.parent || !(b.parent instanceof THREE.Bone)) || null
  const restPoseOf = pk => {
    const out = {}
    for (const j of pk.meta.skins?.[0]?.joints || []) {
      const n = pk.meta.nodes[j]
      if (!n) continue
      const q = new THREE.Quaternion(), p = new THREE.Vector3()
      new THREE.Matrix4().fromArray(n.transform || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).decompose(p, q, new THREE.Vector3())
      out[n.name] = { q, p }
    }
    return out
  }
  const rMesh = restPoseOf(assets.avatarPk), rAnim = restPoseOf(idlePk)
  // assets.js builds the movement clips with this per-joint frame fix (and leaves it off there
  // because the movement pack shares the avatar's joint frames); the idle pack does not, so its
  // absolute orientations and translations have to be re-expressed in the avatar's joint frames.
  const frameFix = {}
  for (const [name, va] of Object.entries(rMesh)) {
    const an = rAnim[name]
    if (an) frameFix[name] = { q: va.q.clone().multiply(an.q.clone().invert()), meshRest: va.p, animRest: an.p }
  }
  const clips = buildClips(idlePk, myChar.root, { fps: table.fps, clips: { paintIdle: table.clips.paintIdle }, frameFix })
  // buildClips binds every channel of the idle pack by node name, and that pack is a whole title
  // scene: besides the 26 joints it animates its own scene nodes (props, its root node), which
  // would land on the avatar's same-named nodes and drag the skeleton away. Its root joint also
  // sits at the title spot instead of the avatar's origin - so keep the bone tracks only and drop
  // the root's translation (the hips keep theirs, which is the idle's breathing motion).
  for (const name of Object.keys(clips)) {
    const src = clips[name]
    const keep = []
    for (const track of src.tracks) {
      const [uuid, prop] = track.name.split('.')
      const obj = myChar.root.getObjectByProperty('uuid', uuid)
      if (!obj || !boneSet.has(obj) || prop === 'scale') continue
      if (prop === 'position' && obj === rootBone) continue
      keep.push(track)
    }
    clips[name] = new THREE.AnimationClip(src.name, src.duration, keep)
  }
  const jake = makeCharacter({ character: myChar, clips })
  const inner = jake.wrap.children[0].children[0]
  // the baked meshes carry the bind pose's bounds, which are far from the animated pose
  for (const b of myChar.bakes) b.mesh.frustumCulled = false
  // makeCharacter grounds the runner with the run cycle; this build has no run clip, so sample
  // paintIdle instead and put the lowest point it reaches on the ground (pack +z is up).
  {
    const act = jake.actions.paintIdle
    act.reset(); act.setLoop(THREE.LoopRepeat, Infinity); act.play()
    let minZ = Infinity
    const steps = 24
    for (let i = 0; i <= steps; i++) {
      act.time = act.getClip().duration * i / steps
      jake.mixer.update(0)
      jake.normalizeBones()
      jake.rig.updateMatrixWorld(true)
      myChar.updateSkins()
      for (const b of myChar.bakes) {
        const p = b.bakedPos
        for (let k = 2; k < p.length; k += 3) if (p[k] < minZ) minZ = p[k]
      }
    }
    act.stop()
    if (Number.isFinite(minZ)) inner.position.z = -minZ
  }
  jake.wrap.position.set(CFG.jake.x, CFG.jake.y, CFG.jake.z)
  jake.wrap.rotation.y = THREE.MathUtils.degToRad(CFG.jake.rotYDeg)
  jake.wrap.scale.setScalar(CFG.jake.scale || 1)
  // the packs' character materials are unlit; the title shot is a night yard, so he gets the
  // same cool, slightly dimmed grade the environment pieces already carry in assets.js
  if (CFG.jake.tint) {
    const done = new Set()
    for (const b of myChar.bakes) {
      const m = b.mesh.material
      if (!m || done.has(m)) continue
      done.add(m)
      m.color.setRGB(CFG.jake.tint[0], CFG.jake.tint[1], CFG.jake.tint[2])
    }
  }
  scene.add(jake.wrap)
  scene.add(jake.rig)
  jake.play('paintIdle', { rate: CFG.clipRate })
  if (CFG.clipStart) jake.actions.paintIdle.time = CFG.clipStart

  // The spray can: a clone of the props pack's can. The bones live in the pack's own (untransformed)
  // space while the baked meshes are moved into `inner`, so the can is not parented to the bone:
  // a holder in the scene follows the hand's world position every frame and keeps the can upright
  // in the yard's frame, which reads as "held" instead of swinging with the wrist.
  const holder = new THREE.Group()
  holder.name = 'spray_can_holder'
  scene.add(holder)
  const grip = new THREE.Group()
  holder.add(grip)
  grip.rotation.set(
    THREE.MathUtils.degToRad(CFG.grip.rotDeg[0]),
    THREE.MathUtils.degToRad(CFG.grip.rotDeg[1]),
    THREE.MathUtils.degToRad(CFG.grip.rotDeg[2]),
  )
  grip.position.set(CFG.grip.pos[0], CFG.grip.pos[1], CFG.grip.pos[2])
  let handCan = null
  if (canNode) {
    handCan = canNode.clone(true)
    handCan.visible = true
    handCan.traverse(o => { o.visible = true; if (o.isMesh) o.frustumCulled = false })
    // SCALE.character * 0.01 = 0.215 world units per model unit at grip.scale 1 (a 0.42 unit can)
    handCan.scale.setScalar(SCALE.character * 0.01 * CFG.grip.scale)
    grip.add(handCan)
    // centre the can on the grip: measure its extent in the grip's frame (the holder is still at
    // the origin before the first update) and shift it so the fist sits around the can's lower
    // half and the nozzle sticks out above it
    const savedRot = grip.rotation.clone(), savedPos = grip.position.clone()
    grip.rotation.set(0, 0, 0)
    grip.position.set(0, 0, 0)
    holder.updateWorldMatrix(true, true)
    const bb = new THREE.Box3().setFromObject(handCan)
    const h = bb.max.y - bb.min.y
    handCan.position.x -= (bb.min.x + bb.max.x) / 2
    handCan.position.y -= (bb.min.y + bb.max.y) / 2 - h * (CFG.grip.lift ?? 0.15)
    handCan.position.z -= (bb.min.z + bb.max.z) / 2
    grip.rotation.copy(savedRot)
    grip.position.copy(savedPos)
  } else {
    console.warn('[title3d] props-start sprayCan node not found')
  }
  const handBone = myChar.skeletons[0]?.bones.find(b => b.name === CFG.grip.bone) || null
  if (!handBone) console.warn('[title3d] hand bone not found:', CFG.grip.bone)
  // The bones live in the pack's chain frame while the baked meshes are expressed in the model
  // node's frame (pk.js bridges the two through the bind basis), so the bone matrix cannot be
  // used directly: the can is pinned to the skinned vertices of the hand instead, whose baked
  // positions are in exactly the frame the meshes are drawn in.
  const gripVerts = []
  {
    const handNames = new Set([CFG.grip.bone, CFG.grip.bone.replace(/Hand_jnt$/, 'HandTip_jnt'), CFG.grip.bone.replace(/Hand_jnt$/, 'Thumb_jnt'), CFG.grip.bone.replace(/Hand_jnt$/, 'Index_jnt')])
    for (const b of myChar.bakes) {
      if (!b.mesh.visible || !b.skinIndex || !b.skinWeight) continue
      // every bake has its own skeleton, and the joint order differs between the body and the head
      const handIdx = new Set()
      ;(b.skeleton?.bones || []).forEach((bone, i) => { if (handNames.has(bone.name)) handIdx.add(i) })
      if (!handIdx.size) continue
      const si = b.skinIndex, sw = b.skinWeight, list = []
      for (let i = 0; i < si.count; i++) {
        let best = -1, bw = 0
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k) } }
        if (handIdx.has(best)) list.push(i)
      }
      if (list.length) gripVerts.push({ bake: b, list })
    }
    if (!gripVerts.length) console.warn('[title3d] no hand vertices found for', CFG.grip.bone)
  }
  const handPos = new THREE.Vector3()
  // The reference shot has Jake's head turned to the wall's left end (his face in profile) while
  // the paintIdle pose keeps it square to the wall, so the head gets an extra yaw after the mixer
  // has written the pose. The rig is untransformed, so the pack's +y is the character's up axis.
  const headBone = myChar.skeletons[0]?.bones.find(b => b.name === 'Head_jnt') || null
  const headQ = new THREE.Quaternion(), headPQ = new THREE.Quaternion(), headYaw = new THREE.Quaternion()
  const UP = new THREE.Vector3(0, 1, 0)
  // the turn is only applied around the hero pose, so the rest of the clip keeps its own acting
  function headWeight() {
    if (!CFG.jake.headYawDeg) return 0
    const [a, b] = CFG.jake.headYawWindow || [CFG.clipStart - 1.5, CFG.clipStart + 1.5]
    const t = jake.actions.paintIdle ? jake.actions.paintIdle.time : 0
    return Math.min(THREE.MathUtils.smoothstep(t, a - 1, a), 1 - THREE.MathUtils.smoothstep(t, b, b + 1))
  }

  // ---- frame ---------------------------------------------------------------------------------
  function update(dt) {
    jake.mixer.update(dt)
    jake.normalizeBones()
    const hw = headWeight()
    if (headBone && hw > 0.001) {
      headBone.updateWorldMatrix(true, false)
      headBone.getWorldQuaternion(headQ)
      headPQ.copy(headBone.parent.getWorldQuaternion(new THREE.Quaternion())).invert()
      headYaw.setFromAxisAngle(UP, THREE.MathUtils.degToRad(CFG.jake.headYawDeg * hw))
      headBone.quaternion.copy(headPQ.multiply(headQ.premultiply(headYaw)))
    }
    scene.updateMatrixWorld(true)
    myChar.updateSkins()
    if (gripVerts.length) {
      let n = 0
      handPos.set(0, 0, 0)
      for (const { bake, list } of gripVerts) {
        const p = bake.bakedPos
        for (const i of list) { handPos.x += p[i * 3]; handPos.y += p[i * 3 + 1]; handPos.z += p[i * 3 + 2]; n++ }
      }
      if (n) holder.position.copy(handPos.multiplyScalar(1 / n)).applyMatrix4(inner.matrixWorld)
    }
  }
  function resize(w, h) {
    const aspect = w / Math.max(1, h)
    camera.aspect = aspect
    // keep the horizontal field of view of the 16:9 reference on narrower screens, so the wall
    // still fills the width and only the top / bottom get cropped
    const ref = 16 / 9
    if (aspect < ref) {
      const half = Math.tan(THREE.MathUtils.degToRad(CFG.fov) / 2) * ref
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half / aspect))
    } else {
      camera.fov = CFG.fov
    }
    camera.updateProjectionMatrix()
  }
  resize(1280, 720)
  update(0)

  function dispose() {
    scene.traverse(o => {
      if (o.isMesh && o.geometry) o.geometry.dispose()
    })
    for (const o of owned) o.dispose && o.dispose()
    jake.mixer.stopAllAction()
    jake.mixer.uncacheRoot(myChar.root)
  }

  return {
    scene, camera, update, resize, dispose,
    // handy for tuning / screenshots
    debug: { CFG, info, jake, myChar, inner, holder, grip, handCan, handBone, yard, train, env, props, bagGroup, shadow, idlePk, frameFix },
    setTime(t) { const a = jake.actions.paintIdle; a.time = t; jake.mixer.update(0); update(0) },
  }
}
