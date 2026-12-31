// Test only: a chess board in a plain window at (300,150); every click on it is written to clicks.txt as "column row".
import java.awt.Graphics;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import javax.imageio.ImageIO;
import javax.swing.JPanel;
import javax.swing.JWindow;

public class Board {
    public static void main(String[] a) throws IOException {
        var image = ImageIO.read(new File(a[0]));
        var window = new JWindow();
        var panel = new JPanel() {
            protected void paintComponent(Graphics g) {
                g.drawImage(image, 0, 0, null);
            }
        };
        panel.addMouseListener(new MouseAdapter() {
            public void mousePressed(MouseEvent e) {
                try (var out = new FileWriter("clicks.txt", true)) {
                    out.write(e.getX() / 50 + " " + e.getY() / 50 + "\n");
                } catch (IOException ignored) {
                }
            }
        });
        window.setAlwaysOnTop(true);
        window.setContentPane(panel);
        window.setBounds(300, 150, 400, 400);
        window.setVisible(true);
        window.toFront();
    }
}
